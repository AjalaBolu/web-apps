"""Exercise the actual SQL under the same roles as app requests."""
import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import hashlib
import re
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = next((ROOT / 'supabase/migrations').glob('*_flow_storage.sql'))
SOCKET = os.environ['FLOW_TEST_SOCKET']
PORT = os.environ['FLOW_TEST_DB_PORT']
DB = ['-h', SOCKET, '-p', PORT, '-d', 'postgres']
PSQL = ['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', *DB]


def literal(value):
    if value is None:
        return 'null'
    if not isinstance(value, str):
        value = json.dumps(value)
    return "'" + value.replace("'", "''") + "'"


def identity(user, fixtures=False):
    return (f"set role authenticated; set request.jwt.claim.sub = {literal(user)};"
            f"set notes.flow_fixtures = '{'on' if fixtures else 'off'}';")


def sql(statement, user=None, *, fixtures=False, error=None, database='postgres'):
    prefix = identity(user, fixtures) if user is not None else ''
    command = [*PSQL[:-1], database, '-c', prefix + statement]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if error is None:
        assert result.returncode == 0, result.stderr
        return result.stdout.strip()
    assert result.returncode != 0 and error in result.stderr, result.stderr or result.stdout
    return result.stderr


def page(page_id=None, *, doc=None, paper='lined', position=1):
    return dict(id=page_id or str(uuid4()), position=position, paper=paper,
                doc=doc if doc is not None else {'blocks': [], 'ink': []})


def save_sql(note, revision, pages, flow=None, operation='save'):
    args = (note, revision, 'Title', 'Legacy projection', pages, flow, operation)
    return f"select public.save_note_content({', '.join(map(literal, args))});"


def read(note, user):
    value = sql(f"select public.read_note_content('{note}');", user)
    return json.loads(value) if value else None


def notes_image(note, owner):
    image = str(uuid4())
    path = f'{owner}/{note}/{image}.jpg'
    sql(f"insert into storage.objects values ('note-images', '{path}');"
        f"insert into public.note_images (id,note_id,storage_path) values ('{image}','{note}','{path}');",
        owner)
    return image, path


def change(document, path, value):
    changed = copy.deepcopy(document)
    parent = changed
    for key in path[:-1]:
        parent = parent[key]
    parent[path[-1]] = value
    return changed


def main():
    a, b = str(uuid4()), str(uuid4())
    legacy, foreign_note, other, flow_note, race = [str(uuid4()) for _ in range(5)]
    sql(f"insert into auth.users values ('{a}'), ('{b}');")
    for owner, notes in ((a, (legacy, other, flow_note, race)), (b, (foreign_note,))):
        sql(f"insert into public.notebooks (id,title) values ('{owner}','Fixture');", owner)
        for note in notes:
            sql(f"insert into public.notes (id,notebook_id,title,position) "
                f"values ('{note}','{owner}','Before',1);", owner)

    raised = set()

    def reject(message, statement, user=a, *, fixtures=False):
        sql(statement, user, fixtures=fixtures, error=message)
        raised.add(message)

    def fail(message, note, revision, pages, flow=None, *, operation='save', fixtures=False):
        reject(message, save_sql(note, revision, pages, flow, operation), fixtures=fixtures)

    first = page(legacy)
    foreign_page = page(foreign_note)
    assert sql(save_sql(foreign_note, '0', [foreign_page]), b) == '1'
    foreign_image, foreign_path = notes_image(foreign_note, b)
    own_image, own_path = notes_image(legacy, a)
    other_image, _ = notes_image(other, a)
    assert sql(f"select count(*) from storage.objects where name = '{foreign_path}';", a) == '0'
    assert sql(f"select count(*) from public.note_images where id = '{foreign_image}';", a) == '0'
    reject('sign in required', save_sql(legacy, '0', [first]), user='')
    fail('note unavailable', foreign_note, '1', [foreign_page])
    fail('note revision conflict', legacy, '1', [first])
    fail('invalid content operation', legacy, '0', [first], operation='unknown')
    fail('flow fixture operations are disabled', legacy, '0', None, operation='snapshot')
    fail('note format change is disabled', legacy, '0', [first], {}, fixtures=True)
    fail('invalid note content', legacy, '0', {})
    fail('keep at least one page', legacy, '0', [])
    fail('invalid page', legacy, '0', [first, first])
    fail('invalid legacy page', legacy, '0', [page(doc={})])
    fail('invalid legacy block', legacy, '0', [page(doc={'blocks': [{'type': 'image'}], 'ink': []})])

    # An image reference can occur on an object without a type, even inside an unknown legacy field.
    typeless = dict(blocks=[], ink=[], extra={'typeAbsent': {'imageId': own_image}})
    invalid = change(typeless, ('extra', 'typeAbsent', 'imageId'), None)
    fail('invalid image reference', legacy, '0', [page(doc=invalid)])
    for image in (other_image, foreign_image, str(uuid4())):
        invalid = change(typeless, ('extra', 'typeAbsent', 'imageId'), image)
        fail('image unavailable for this note', legacy, '0', [page(doc=invalid)])
        placement = {'blocks': [{'type': 'image', 'imageId': image}], 'ink': []}
        fail('image unavailable for this note', legacy, '0', [page(doc=placement)])
    malformed = change(typeless, ('extra', 'typeAbsent', 'imageId'), 'not-a-uuid')
    sql(save_sql(legacy, '0', [page(doc=malformed)]), a, error='22P02')
    first['doc'] = typeless
    assert sql(save_sql(legacy, '0', [first]), a) == '1'
    other_page = page(other)
    assert sql(save_sql(other, '0', [other_page]), a) == '1'
    fail('page unavailable for this note', legacy, '1', [other_page])
    fail('page unavailable for this note', legacy, '1', [foreign_page])
    assert read(legacy, a)['pages'][0]['id'] == legacy
    assert read(other, a)['pages'][0]['id'] == other
    assert read(legacy, a)['edit_revision'] == '1'
    assert read(legacy, b) is None
    assert read(foreign_note, b)['pages'][0]['id'] == foreign_note
    print('Legacy: saved; strict typeless JSON scanned; stale, invalid and cross-note saves rolled back.')

    section_id, flow_page_id = str(uuid4()), str(uuid4())
    flow_image, _ = notes_image(flow_note, a)
    wrapped = dict(type='wrapImage', attrs=dict(id=str(uuid4()), imageId=flow_image, w=100, h=80, align='left'))
    floated = dict(id=str(uuid4()), imageId=flow_image, w=100, h=80, x=20, y=20, z=1)
    content = dict(type='doc', content=[
        dict(type='paragraph', content=[dict(type='text', text='Flow word'), wrapped]),
        dict(type='codeBlock', attrs={'language': 'python'},
             content=[dict(type='text', text='if x:\n    y()')]),
    ])
    flow = dict(version=1, sections=[
        dict(id=section_id, boundary='pinned', sheetIds=[flow_page_id], content=content),
    ])
    flow_pages = [page(flow_page_id, doc=dict(version=1, sectionId=section_id, ordinal=0,
                                             floatingImages=[floated], ink=[]))]

    # Seed only a synthetic already-flow note. No conversion RPC exists in step 3.
    def seed_flow(note, revision, document):
        sql(f"set notes.content_write = '{a}/{note}';"
            f"update public.notes set flow_doc = {literal(document)}, edit_revision = {revision} "
            f"where id = '{note}';", a)

    seed_flow(flow_note, 0, flow)
    fail('legacy snapshot required', flow_note, '0', None, operation='snapshot', fixtures=True)
    fail('recovery requires manual reconciliation', flow_note, '0', None, operation='restore', fixtures=True)
    fail('invalid flow page metadata', flow_note, '0', [first], flow, fixtures=True)
    fail('invalid flow document', flow_note, '0', flow_pages, {'version': 2}, fixtures=True)
    fail('invalid flow section', flow_note, '0', flow_pages,
         change(flow, ('sections', 0, 'boundary'), 'unknown'), fixtures=True)
    fail('invalid section sheet count', flow_note, '0', flow_pages,
         change(flow, ('sections', 0, 'sheetIds'), []), fixtures=True)
    fail('invalid section sheet reference', flow_note, '0', flow_pages,
         change(flow, ('sections', 0, 'sheetIds'), [str(uuid4())]), fixtures=True)
    fail('each page must belong to one section', flow_note, '0', flow_pages,
         change(flow, ('sections',), []), fixtures=True)
    fail('invalid flow content node', flow_note, '0', flow_pages,
         change(flow, ('sections', 0, 'content', 'content', 0, 'type'), 'unknown'), fixtures=True)
    fail('invalid image placement', flow_note, '0', flow_pages,
         change(flow, ('sections', 0, 'content', 'content', 0, 'content', 1, 'attrs', 'w'), 0),
         fixtures=True)
    for image in (other_image, foreign_image, str(uuid4())):
        bad_wrap = change(flow, ('sections', 0, 'content', 'content', 0, 'content', 1, 'attrs', 'imageId'), image)
        fail('image unavailable for this note', flow_note, '0', flow_pages, bad_wrap, fixtures=True)
        bad_float = change(flow_pages, (0, 'doc', 'floatingImages', 0, 'imageId'), image)
        fail('image unavailable for this note', flow_note, '0', bad_float, flow, fixtures=True)
    assert sql(save_sql(flow_note, '0', flow_pages, flow), a, fixtures=True) == '1'
    assert read(flow_note, a)['body_text'] == 'Flow word\nif x:\n    y()'
    print('Flow: validated sections, pinned sheets, wrap and float image references, and literal code projection.')

    rich = {'blocks': [
        {'type': 'text', 'content': {'type': 'doc', 'content': [
            {'type': 'paragraph', 'content': [{'type': 'text', 'marks': [{'type': 'bold'}], 'text': 'Original'}]},
        ]}},
        {'type': 'code', 'code': '  x()\n\tkeep whitespace'},
        {'type': 'image', 'imageId': own_image},
    ], 'ink': [], 'future': {'preserve': True}}
    # Reuse the legacy note with its existing image and capture a blank second sheet as well.
    archived_pages = [page(legacy, doc=rich), page(paper='blank', position=2)]
    assert sql(save_sql(legacy, '1', archived_pages), a) == '2'
    assert sql(save_sql(legacy, '2', None, operation='snapshot'), a, fixtures=True) == '2'
    archive_query = f"select to_jsonb(r) from public.note_recovery r where note_id = '{legacy}';"
    archive = json.loads(sql(archive_query, a))
    assert archive['image_ids'] == [own_image]
    assert len(archive['page_snapshot']) == 2
    assert sql(archive_query, b) == ''
    sql('set role anon; select * from public.note_recovery;', error='42501')
    sql('set role anon; ' + save_sql(legacy, '2', archived_pages), error='42501')
    sql(f"delete from public.note_recovery where note_id = '{legacy}';", a, error='42501')
    sql(f"update public.note_recovery set source_revision = 3 where note_id = '{legacy}';", a, error='42501')
    sql(save_sql(legacy, '2', None, operation='snapshot'), a, fixtures=True, error='23505')
    assert sql(f"delete from public.note_images where id = '{own_image}' returning id;", a) == ''
    assert sql(f"update public.note_images set kind = 'processed' where id = '{own_image}' returning id;", a) == ''
    assert sql(f"delete from storage.objects where name = '{own_path}' returning name;", a) == ''
    assert sql(f"update storage.objects set name = '{own_path}.new' where name = '{own_path}' returning name;", a) == ''
    rehearse_backup(archive_query, a)

    seed_flow(legacy, 3, flow)
    assert sql(save_sql(legacy, '3', None, operation='restore'), a, fixtures=True) == '4'
    restored = read(legacy, a)
    assert all(restored[key] == archive['note_snapshot'][key] for key in ('title', 'body_text'))
    assert restored['edit_revision'] == '4' and not restored['has_flow']
    actual_pages = json.loads(sql(f"select jsonb_agg(to_jsonb(p) order by position,id) "
                                 f"from public.note_pages p where note_id = '{legacy}';", a))
    assert actual_pages == archive['page_snapshot']
    seed_flow(legacy, 5, flow)
    fail('recovery requires manual reconciliation', legacy, '5', None, operation='restore', fixtures=True)
    assert read(legacy, a)['edit_revision'] == '5'
    sql(f"delete from public.notes where id = '{legacy}';", a)
    assert sql(archive_query, a) == ''
    assert sql(f"select count(*) from public.note_images where id = '{own_image}';", a) == '0'
    assert sql(f"delete from storage.objects where name = '{own_path}' returning name;", a) == own_path
    print('Recovery: capture, immutable archive, retention policies, exact page restore, later-edit refusal and cascade passed.')

    check_race(race, a)
    expected = set(re.findall(r"raise exception '([^']+)'", MIGRATION.read_text()))
    expected.remove('use the guarded content save')
    assert raised == expected, (expected - raised, raised - expected)
    print(f'Exercised all {len(raised)} explicit raises in save_note_content.')


def rehearse_backup(archive_query, user):
    with tempfile.TemporaryDirectory(prefix='backup-', dir=SOCKET) as temp:
        backup = Path(temp)
        subprocess.run(['pg_dump', *DB, '-Fc', '-f', backup / 'rows.dump'], check=True)
        object_file = backup / 'fixture.jpeg'
        object_file.write_bytes(bytes.fromhex('ffd8ffe000104a46494600010100000100010000ffd9'))
        shutil.copyfile(object_file, backup / 'object.backup')
        sql('create database flow_restore;')
        subprocess.run(['pg_restore', *DB[:-1], 'flow_restore', '--exit-on-error', backup / 'rows.dump'], check=True)
        restored = backup / 'restored.jpeg'
        shutil.copyfile(backup / 'object.backup', restored)
        assert hashlib.sha256(object_file.read_bytes()).digest() == hashlib.sha256(restored.read_bytes()).digest()
        assert sql(archive_query, user) == sql(archive_query, user, database='flow_restore')
        for table in ('notes', 'note_pages', 'note_images', 'note_recovery'):
            query = f'select to_jsonb(t) from public.{table} t order by 1;'
            assert sql(query, user) == sql(query, user, database='flow_restore')
        sql('drop database flow_restore;')
    print('Backup: pg_dump/pg_restore matched all fixture rows and the separate image SHA-256.')


def check_race(note, user):
    first = page(note, paper='grid')
    second = page(note, paper='dotted')
    with subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True) as winner:
        winner.stdin.write('begin;' + identity(user) + save_sql(note, '0', [first]) + '\n')
        winner.stdin.flush()
        assert winner.stdout.readline().strip() == '1'
        environment = dict(os.environ, PGAPPNAME='notes_flow_race_second')
        with subprocess.Popen([*PSQL, '-c', identity(user) + save_sql(note, '0', [second])],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                              env=environment) as loser:
            try:
                for _ in range(100):
                    if sql("select wait_event_type from pg_stat_activity "
                           "where application_name = 'notes_flow_race_second';") == 'Lock':
                        break
                    time.sleep(0.03)
                else:
                    raise AssertionError('second save did not block on the note lock')
            finally:
                winner.stdin.write('commit;\n')
                winner.stdin.close()
            assert 'PT409' in loser.communicate(timeout=5)[1]
        assert winner.wait(timeout=5) == 0, winner.stderr.read()
    result = read(note, user)
    assert result['edit_revision'] == '1' and result['pages'][0]['doc'] == first['doc']
    assert result['pages'][0]['paper'] == 'grid'
    print('Race: second authenticated session waited on the lock and returned PT409 after the first committed.')


if __name__ == '__main__':
    main()
