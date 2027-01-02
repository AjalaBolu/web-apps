import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'

const endpoint = process.env.FLOW_TEST_REST_URL
const owner = process.env.FLOW_TEST_API_OWNER
const visitor = process.env.FLOW_TEST_API_VISITOR

function token(user) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const input = encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
    encode({ sub: user, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 300 })
  return input + '.' + createHmac('sha256', process.env.PGRST_JWT_SECRET).update(input).digest('base64url')
}

async function request(method, path, payload, { user = owner, status = 200, headers = {} } = {}) {
  const response = await fetch(endpoint + '/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(user && { Authorization: 'Bearer ' + token(user) }),
      ...headers,
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const data = await response.text()
  assert.equal(response.status, status, method + ' ' + path + ' ' + data)
  return data && JSON.parse(data)
}

const get = path => request('GET', path)
const post = (path, payload) => request('POST', path, payload, { status: 201 })
const patch = (table, id, payload) => request('PATCH', table + '?id=eq.' + id, payload)
const remove = (table, id) => request('DELETE', table + '?id=eq.' + id)
const read = note => request('POST', 'rpc/read_note_content', { p_note_id: note })
const doc = (...blocks) => ({ blocks, ink: [] })
const sheet = (note, id, position, paper = 'lined') => ({
  id, note_id: note, position, paper, doc: doc(),
})
const saveValues = (note, revision, pages, title = 'Renamed note') => ({
  p_note_id: note, p_expected_revision: revision, p_title: title, p_body_text: 'searchable body', p_pages: pages,
})
const save = (...args) => request('POST', 'rpc/save_note_content', saveValues(...args))

const [book] = await post('notebooks', { title: 'Fixture' })
const [parent] = await post('topics', { title: 'Parent', notebook_id: book.id, parent_id: null, position: 1 })
const [topic] = await post('topics', { title: 'Topic', notebook_id: book.id, parent_id: null, position: 2 })
const [updatedTopic] = await patch('topics', topic.id, {
  notebook_id: book.id, title: 'Renamed topic', parent_id: parent.id, position: 3,
})
assert.equal(updatedTopic.title, 'Renamed topic')
assert.equal(updatedTopic.parent_id, parent.id)
assert.equal(updatedTopic.position, 3)

const [note] = await post('notes', {
  title: 'Untitled note', body_text: '', notebook_id: book.id, topic_id: parent.id, position: 1,
})
const initial = await read(note.id)
assert.deepEqual(initial.pages, [])
assert.equal(initial.has_flow, false)
assert.equal(initial.edit_revision, '0')
const first = sheet(note.id, note.id, 1)
assert.equal(await save(note.id, '0', [first]), '1')
assert.equal((await read(note.id)).title, 'Renamed note')
const [filed] = await patch('notes', note.id, { topic_id: topic.id, position: 2 })
assert.equal(filed.topic_id, topic.id)
const [reordered] = await patch('notes', note.id, { position: 4 })
assert.equal(reordered.position, 4)

const second = sheet(note.id, randomUUID(), 2, 'grid')
assert.equal(await save(note.id, '1', [first, second]), '2')
const [image] = await post('note_images', {
  note_id: note.id, storage_path: owner + '/' + note.id + '/fixture.jpg', kind: 'original',
})
first.doc = doc({ id: randomUUID(), type: 'image', imageId: image.id })
assert.equal(await save(note.id, '2', [first, second]), '3')
assert.equal((await read(note.id)).pages[0].doc.blocks[0].imageId, image.id)
assert.equal((await remove('note_images', image.id))[0].id, image.id)
first.doc = doc()
assert.equal(await save(note.id, '3', [first]), '4')
const reopened = await read(note.id)
assert.equal(reopened.pages.length, 1)
assert.equal(reopened.body_text, 'searchable body')
assert.equal(reopened.edit_revision, '4')
assert.equal(reopened.has_flow, false)
console.log('Data API app writes passed: note and topic CRUD/ordering, legacy open and save, page add/remove, photo metadata add/remove.')

const fakeHeaders = {
  'notes.content_write': owner + '/' + note.id,
  'notes.flow_fixtures': 'on',
}
const schema = await request('GET', '', undefined, { headers: { Accept: 'application/openapi+json' } })
assert.deepEqual(Object.keys(schema.paths).filter(path => path.startsWith('/rpc/')).sort(),
  ['/rpc/read_note_content', '/rpc/save_note_content'])
for (const key of Object.keys(fakeHeaders)) {
  const denial = await request('POST', 'rpc/set_config', {
    setting_name: key, new_value: fakeHeaders[key], is_local: true,
  }, { status: 404 })
  assert.equal(denial.code, 'PGRST202')
}
for (const values of [{ edit_revision: 1 }, { flow_doc: {} }, { title: 'Direct write' }]) {
  const denial = await request('PATCH', 'notes?id=eq.' + note.id, values, { status: 403, headers: fakeHeaders })
  assert.equal(denial.code, '42501')
}
const insert = await request('POST', 'notes', {
  title: 'Direct flow insert', notebook_id: book.id, position: 1, flow_doc: {}, edit_revision: 1,
}, { status: 403, headers: fakeHeaders })
assert.equal(insert.code, '42501')
await request('POST', 'note_pages', second, { status: 403, headers: fakeHeaders })
assert.deepEqual(await request('PATCH', 'note_pages?id=eq.' + note.id,
  { paper: 'dotted' }, { headers: fakeHeaders }), [])
assert.deepEqual(await request('DELETE', 'note_pages?id=eq.' + note.id,
  undefined, { headers: fakeHeaders }), [])
for (const key of Object.keys(fakeHeaders)) {
  const invalid = await request('POST', 'rpc/save_note_content',
    { ...saveValues(note.id, '4', [first]), [key]: fakeHeaders[key] }, { status: 404 })
  assert.equal(invalid.code, 'PGRST202')
}
const denied = await request('POST', 'rpc/save_note_content',
  { ...saveValues(note.id, '4', [first]), p_operation: 'snapshot' }, { status: 403, headers: fakeHeaders })
assert.equal(denied.code, '42501')
assert.equal(denied.message, 'flow fixture operations are disabled')
const stale = await request('POST', 'rpc/save_note_content',
  saveValues(note.id, '3', [second]), { status: 409 })
assert.equal(stale.code, 'PT409')
assert.deepEqual(await read(note.id), reopened)
for (const [user, status] of [[visitor, 200], [null, 401]]) {
  assert.deepEqual(await request('POST', 'rpc/read_note_content', { p_note_id: note.id }, { user, status }),
    user ? null : { code: '42501', details: null, hint: null, message: 'permission denied for function read_note_content' })
}
assert.deepEqual(await request('GET', 'note_recovery', undefined, { user: visitor }), [])
console.log('Data API security passed: no setting RPC, headers and RPC parameters cannot set notes.*; direct, stale, cross-owner and anonymous access denied.')

assert.equal((await remove('notes', note.id))[0].id, note.id)
assert.deepEqual(await get('note_pages?note_id=eq.' + note.id), [])
assert.equal((await remove('topics', topic.id))[0].id, topic.id)
assert.equal((await remove('topics', parent.id))[0].id, parent.id)
console.log('Data API deletion passed: note deletion cascades pages, then child and parent topics can be removed.')
