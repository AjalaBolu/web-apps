import { imagesForNotes, imageDeletionActions } from '../api/images'
import { countLabel, executeDeletion, topicContents } from '../lib/deletion'
import NoteSearch from '../components/NoteSearch'
import { placeNote } from '../lib/placeNote'
import { topicPaths } from '../lib/topicPaths'
import { useEffect, useRef, useState } from 'react'
import { listNotebooks, saveNotebook, deleteNotebook } from '../api/notebooks'
import { listTopics, saveTopic, deleteTopic } from '../api/topics'
import { listNotes, saveNote, deleteNote } from '../api/notes'
import Settings from '../components/Settings'
import NotebookList from './NotebookList'
import NoteEditor, { type Draft } from './NoteEditor'

const byPosition = (a: { position: number; id: string }, b: typeof a) =>
  a.position - b.position || a.id.localeCompare(b.id)

async function load() {
  const [books, topics, notes] = await Promise.all([listNotebooks(), listTopics(), listNotes()])
  return { books: books.sort((a, b) => a.title.localeCompare(b.title)),
    topics: topics.sort(byPosition), notes: notes.sort(byPosition) }
}

function errorText(error: unknown) {
  return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Request failed.'
}

export default function Workspace({ user, email, signOut }: { user: string; email?: string; signOut: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof load>>>()
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [error, setError] = useState('')
  const [bookId, setBookId] = useState('')
  const [topicId, setTopicId] = useState<string | null>(null)
  const [editor, setEditor] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    load().then(value => { if (active) setData(value) })
      .catch(e => { if (active) setError(errorText(e)) })
    return () => { active = false }
  }, [revision])

  function refresh() {
    setData(undefined)
    setError('')
    setRevision(n => n + 1)
  }

  async function run(change: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await change()
      refresh()
    } catch (e) {
      setError(errorText(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (!data) return error ? <p role="alert">{error} <button onClick={refresh}>Retry</button></p> : <p>Loading notebooks…</p>
  const book = data.books.find(b => b.id === bookId)
  const topics = data.topics.filter(t => t.notebook_id === bookId)
  const topic = topics.find(t => t.id === topicId)
  const notes = data.notes.filter(n => n.notebook_id === bookId)
  const filed = notes.filter(n => n.topic_id === topicId)
  const editing = notes.find(n => n.id === editor)

  function openBook(id: string) {
    setBookId(id)
    setTopicId(null)
    setEditor(null)
    setError('')
  }

  function nameBook(rename: boolean) {
    const title = window.prompt(rename ? 'Rename notebook' : 'New notebook name', rename ? book?.title : '')?.trim()
    if (title) void run(async () => {
      const saved = await saveNotebook({ title }, rename ? bookId : undefined)
      openBook(saved.id)
    })
  }

  function nameTopic(rename: boolean) {
    const title = window.prompt(rename ? 'Rename topic' : 'New topic name', rename ? topic?.title : '')?.trim()
    if (!title) return
    void run(async () => {
      const saved = await saveTopic({ title, notebook_id: bookId,
        parent_id: rename && topic ? topic.parent_id : topicId,
        position: rename && topic ? topic.position : (topics.at(-1)?.position ?? 0) + 1 }, rename ? topicId! : undefined)
      setTopicId(saved.id)
    })
  }

  function removeTopic() {
    if (!topic) return
    void run(async () => {
      const [currentTopics, currentNotes] = await Promise.all([listTopics(), listNotes()])
      const plan = topicContents(topic, currentTopics, currentNotes)
      const counts = countLabel(plan.topics.length - 1, 'subtopic') + ' and ' + countLabel(plan.notes.length, 'note')
      const images = await imagesForNotes(plan.notes.map(n => n.id))
      const photos = images.length ? ', including ' + countLabel(images.length, 'photo') : ''
      if (!window.confirm('Delete “' + topic.title + '” and ' + counts + photos + '?')) return
      try {
        await executeDeletion([
          ...imageDeletionActions(images),
          ...plan.notes.map(n => ({ label: 'note “' + n.title + '”', remove: () => deleteNote(n.id) })),
          ...plan.topics.map(t => ({ label: 'topic “' + t.title + '”', remove: () => deleteTopic(t.id) })),
        ])
      } catch (e) {
        setRevision(n => n + 1)
        throw e
      }
      setTopicId(null)
    })
  }

  function storeNote(draft: Draft, before: string) {
    void run(async () => {
      const group = notes.filter(n => n.topic_id === draft.topic_id && n.id !== editing?.id)
      const index = before ? group.findIndex(n => n.id === before) : group.length
      const unchanged = editing && editing.topic_id === draft.topic_id
        && notes.filter(n => n.topic_id === draft.topic_id).findIndex(n => n.id === editing.id) === index
      const position = unchanged ? editing.position : await placeNote(group, index)
      await saveNote({ ...draft, notebook_id: bookId, position }, editing?.id)
      setTopicId(draft.topic_id)
      setEditor(null)
    })
  }

  function removeEditingNote() {
    if (!editing) return
    if (window.confirm('Delete this note and its photos?')) void run(async () => {
      const images = await imagesForNotes([editing.id])
      await executeDeletion([...imageDeletionActions(images),
        { label: 'note “' + editing.title + '”', remove: () => deleteNote(editing.id) }])
      setEditor(null)
    })
  }

  const chain = topicPaths(topics).find(item => item.topic.id === topicId)?.ancestors ?? []
  const children = topics.filter(t => t.parent_id === topicId)
  return <fieldset disabled={busy} className="workspace">
    {error && <p role="alert">{error}</p>}
    {editor !== null && book ? <NoteEditor user={user} note={editing} topicId={topicId} topics={topics} notes={notes}
      save={storeNote} close={() => setEditor(null)} remove={removeEditingNote} />
    : <>
      <div className="shelf-bar">
        <nav aria-label="Breadcrumb" className="crumbs">
          <button onClick={() => openBook('')}>Notebooks</button>
          {book && <button aria-label={book.title} onClick={() => openBook(book.id)}>{book.title}</button>}
          {chain.map(id => <button key={id} aria-label={topics.find(t => t.id === id)?.title} onClick={() => setTopicId(id)}>{topics.find(t => t.id === id)?.title}</button>)}
          {topic && <span aria-current="page">{topic.title}</span>}
        </nav>
        <div className="tools">
          <Settings label="Search notes" search><NoteSearch notes={data.notes} books={data.books} open={n => {
            openBook(n.notebook_id)
            setTopicId(n.topic_id)
            setEditor(n.id)
          }} /></Settings>
          <Settings key={topicId ?? bookId} label={topic ? 'Topic settings' : book ? 'Notebook settings' : 'Library settings'}>
            {!book ? <button onClick={() => nameBook(false)}>New notebook</button> : <>
              <button onClick={e => { e.currentTarget.closest('dialog')?.close(); setEditor('new') }}>New note</button>
              <button onClick={() => nameTopic(false)}>{topic ? 'New subtopic' : 'New topic'}</button>
              {topic ? <>
                <button onClick={() => nameTopic(true)}>Rename topic</button>
                <label>Move topic to<select value={topic.parent_id ?? ''} onChange={e => {
                  const parent_id = e.target.value || null
                  void run(async () => { await saveTopic({ ...topic, parent_id }, topic.id) })
                }}>
                  <option value="">Notebook root</option>
                  {topicPaths(topics).filter(t => t.topic.id !== topic.id && !t.ancestors.includes(topic.id))
                    .map(t => <option key={t.topic.id} value={t.topic.id}>{t.path}</option>)}
                </select></label>
                <button onClick={removeTopic}>Delete topic</button>
              </> : <>
                <button onClick={() => nameBook(true)}>Rename notebook</button>
                <button onClick={() => {
                  if (window.confirm('Delete this notebook and all its topics, notes, and photos?')) void run(async () => {
                    const ids = (await listNotes()).filter(n => n.notebook_id === bookId).map(n => n.id)
                    const images = await imagesForNotes(ids)
                    await executeDeletion([...imageDeletionActions(images),
                      { label: 'notebook “' + book.title + '” and its contents', remove: () => deleteNotebook(bookId) }])
                    openBook('')
                  })
                }}>Delete notebook</button>
              </>}
            </>}
            <footer className="account"><span>{email}</span><button onClick={signOut}>Sign out</button></footer>
          </Settings>
        </div>
      </div>
      {!book ? <NotebookList books={data.books} open={openBook} /> : <section>
        <h2>{topic?.title ?? book.title}</h2>
        {children.length > 0 && <section><h3>{topic ? 'Subtopics' : 'Topics'}</h3>
          <div className="covers">{children.map(t => <button className="cover" key={t.id} onClick={() => setTopicId(t.id)}>
            <span>{t.title}</span></button>)}</div></section>}
        <section className="stack"><h3>{topic ? 'Notes' : 'Unfiled notes'}</h3>
          {!filed.length && <p>No notes here yet.</p>}
          {filed.map(n => <button key={n.id} className="note-link" onClick={() => setEditor(n.id)}>
            <strong>{n.title}</strong><span>{n.body_text}</span></button>)}
        </section>
      </section>}
    </>}
  </fieldset>
}
