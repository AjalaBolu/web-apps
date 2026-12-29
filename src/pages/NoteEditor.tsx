import { useState } from 'react'
import type { Note, Topic } from '../types/rows'
import { topicPaths } from '../lib/topicPaths'

export type Draft = Pick<Note, 'title' | 'body_text' | 'topic_id'>
export default function NoteEditor({ note, topicId, topics, save, close }: {
  note?: Note; topicId: string | null; topics: Topic[]
  save: (draft: Draft) => void; close: () => void
}) {
  const [title, setTitle] = useState(note?.title ?? '')
  const [body, setBody] = useState(note?.body_text ?? '')
  const [folder, setFolder] = useState(note ? note.topic_id : topicId)
  return <form className="editor" onSubmit={e => {
    e.preventDefault()
    if (title.trim()) save({ title: title.trim(), body_text: body, topic_id: folder })
  }}>
    <h2>{note ? 'Edit note' : 'New note'}</h2>
    <label>Title<input required value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label>Topic<select value={folder ?? ''} onChange={e => setFolder(e.target.value || null)}>
      <option value="">unfiled</option>
      {topicPaths(topics).map(t => <option key={t.topic.id} value={t.topic.id}>{t.path}</option>)}
    </select></label>
    <label>Body<textarea rows={10} value={body} onChange={e => setBody(e.target.value)} /></label>
    <div className="actions"><button disabled={!title.trim()}>Save note</button>
      <button type="button" onClick={close}>Cancel</button></div>
  </form>
}
