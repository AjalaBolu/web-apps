import NotePhotos from '../components/NotePhotos'
import { useState } from 'react'
import type { Note, Topic } from '../types/rows'
import { topicPaths } from '../lib/topicPaths'

export type Draft = Pick<Note, 'title' | 'body_text' | 'topic_id'>
export default function NoteEditor({ user, note, topicId, topics, notes, save, close }: {
  user: string; note?: Note; topicId: string | null; topics: Topic[]; notes: Note[]
  save: (draft: Draft, before: string) => void; close: () => void
}) {
  const [photoBusy, setPhotoBusy] = useState(false)
  const [title, setTitle] = useState(note?.title ?? '')
  const [body, setBody] = useState(note?.body_text ?? '')
  const [folder, setFolder] = useState(note ? note.topic_id : topicId)
  const originalGroup = notes.filter(n => n.topic_id === note?.topic_id)
  const initialNext = note ? originalGroup[originalGroup.indexOf(note) + 1]?.id : ''
  const [before, setBefore] = useState(initialNext ?? '')
  const siblings = notes.filter(n => n.id !== note?.id && n.topic_id === folder)
  return <form className="editor" onSubmit={e => {
    e.preventDefault()
    if (!photoBusy && title.trim()) save({ title: title.trim(), body_text: body, topic_id: folder }, before)
  }}>
    <h2>{note ? 'Edit note' : 'New note'}</h2>
    <label>Title<input required value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label>Topic<select aria-label="Topic" value={folder ?? ''} onChange={e => { setFolder(e.target.value || null); setBefore('') }}>
      <option value="">unfiled</option>
      {topicPaths(topics).map(t => <option key={t.topic.id} value={t.topic.id}>{t.path}</option>)}
    </select></label>
    <label>Position<select aria-label="Position" value={before} onChange={e => setBefore(e.target.value)}>
      {siblings.map(n => <option key={n.id} value={n.id}>Before {n.title}</option>)}
      <option value="">At the end</option>
    </select></label>
    <label>Body<textarea rows={10} value={body} onChange={e => setBody(e.target.value)} /></label>
    {note ? <NotePhotos user={user} note={note.id} busy={photoBusy} setBusy={setPhotoBusy} />
      : <p>Save this note, then reopen it to add photos.</p>}
    <div className="actions"><button disabled={photoBusy || !title.trim()}>Save note</button>
      <button type="button" disabled={photoBusy} onClick={close}>Cancel</button></div>
  </form>
}
