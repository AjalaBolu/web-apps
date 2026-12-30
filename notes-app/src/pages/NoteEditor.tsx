import { useState } from 'react'
import Settings from '../components/Settings'
import PageCanvas from '../components/PageCanvas'
import type { Note, Topic } from '../types/rows'
import { topicPaths } from '../lib/topicPaths'
import { useCanvas, errorMessage } from '../lib/useCanvas'
import { placeNote } from '../lib/placeNote'
import { db } from '../api/client'
import { uploadPhoto, imageDeletionActions } from '../api/images'
import { executeDeletion } from '../lib/deletion'
import { fit } from '../lib/canvas'
import '../styles/canvas.css'

export default function NoteEditor({ user, note, topics, notes, close, remove }: {
  user: string; note: Note; topics: Topic[]; notes: Note[]
  close: (folder: string | null) => void; remove: () => void
}) {
  const canvas = useCanvas(note)
  const [busy, setBusy] = useState(false)
  const [folder, setFolder] = useState(note.topic_id)
  const siblings = (id: string | null) => notes.filter(n => n.id !== note.id && n.topic_id === id)
  const [before, setBefore] = useState(siblings(folder).find(n => n.position > note.position)?.id ?? '')

  async function action(work: () => Promise<void>) {
    setBusy(true)
    try { await canvas.flush(); await work() } catch (e) { canvas.setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  function file(id: string | null, next: string) {
    void action(async () => {
      const group = siblings(id)
      const position = await placeNote(group, next ? group.findIndex(n => n.id === next) : group.length)
      await db().from('notes').update({topic_id:id, position}).eq('id',note.id).select('id').single().throwOnError()
      setFolder(id); setBefore(next)
    })
  }
  function upload(page: string, files: File[], point: {x:number; y:number}) {
    void action(async () => {
      for (const [i,file] of files.entries()) {
        const image = await uploadPhoto(user,note.id,file)
        canvas.setImages(rows => [...rows,image])
        const bounds = fit({x:point.x+i*24,y:point.y+i*24,w:320,h:240})
        canvas.edit(page,p => ({...p,doc:{...p.doc,blocks:[...p.doc.blocks,
          {type:'image',id:crypto.randomUUID(),imageId:image.id,...bounds}]}}))
        await canvas.flush()
      }
    })
  }
  function removeImage(id: string, done: () => void) {
    if (!window.confirm('Delete this photo from the note and storage?')) return
    void action(async () => {
      await executeDeletion(imageDeletionActions(canvas.images.filter(i => i.id === id)))
      canvas.setImages(rows => rows.filter(i => i.id !== id))
      done()
      await canvas.flush()
    })
  }
  return <article className="canvas-note" aria-label="Note paper" inert={busy}>
    <div className="canvas-bar"><small role="status">{canvas.status}</small><Settings label="Note settings">
      <label>Topic<select value={folder ?? ''} onChange={e => file(e.target.value || null,'')}>
        <option value="">unfiled</option>
        {topicPaths(topics).map(t => <option key={t.topic.id} value={t.topic.id}>{t.path}</option>)}
      </select></label>
      <label>Position<select value={before} onChange={e => file(folder,e.target.value)}>
        {siblings(folder).map(n => <option key={n.id} value={n.id}>Before {n.title}</option>)}
        <option value="">At the end</option>
      </select></label>
      <button onClick={() => void action(async () => close(folder))}>Close note</button>
      <button onClick={() => void action(async () => remove())}>Delete note</button>
    </Settings></div>
    {canvas.error && <p role="alert">{canvas.error} <button onClick={canvas.retry}>Retry</button></p>}
    {canvas.pages.map(page => <PageCanvas key={page.id} page={page} images={canvas.images} removeImage={removeImage}
      upload={(files,point) => upload(page.id,files,point)} edit={change => canvas.edit(page.id,change)} />)}
  </article>
}
