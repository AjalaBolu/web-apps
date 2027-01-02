import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react'
import Settings from '../components/Settings'
import PageCanvas from '../components/PageCanvas'
import type { Note, Topic } from '../types/rows'
import { topicPaths } from '../lib/topicPaths'
import { useCanvas, errorMessage } from '../lib/useCanvas'
import { placeNote } from '../lib/placeNote'
import { fileNote } from '../api/notes'
import { uploadPhoto, imageDeletionActions } from '../api/images'
import { executeDeletion } from '../lib/deletion'
import type { Paper } from '../types/pages'
import { blankPage, fit } from '../lib/canvas'
import '../styles/canvas.css'

export default function NoteEditor({ user, note, topics, notes, close, remove }: {
  user: string; note: Note; topics: Topic[]; notes: Note[]
  close: (folder: string | null) => void; remove: () => void
}) {
  const canvas = useCanvas(note)
  const [busy, setBusy] = useState(false)
  const track = useRef<HTMLDivElement>(null)
  const [currentId, setCurrentId] = useState('')
  const index = Math.max(0, canvas.pages.findIndex(p => p.id === currentId))
  const current = canvas.pages[index]
  const fontKey = 'notes.font.' + user + '.' + note.notebook_id
  const [font, setFont] = useState(() => localStorage.getItem(fontKey) ?? 'Lora')
  const [actionError, setActionError] = useState('')
  const locked = useRef(false)
  const [folder, setFolder] = useState(note.topic_id)
  const siblings = (id: string | null) => notes.filter(n => n.id !== note.id && n.topic_id === id)
  const originalGroup = notes.filter(n => n.topic_id === note.topic_id)
  const [before, setBefore] = useState(originalGroup[originalGroup.findIndex(n => n.id === note.id) + 1]?.id ?? '')

  async function action(work: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setActionError('')
    setBusy(true)
    try { await canvas.flush(); await work() } catch (e) { setActionError(errorMessage(e)) }
    finally { locked.current = false; setBusy(false) }
  }
  function file(id: string | null, next: string) {
    void action(async () => {
      const group = siblings(id)
      const position = await placeNote(group, next ? group.findIndex(n => n.id === next) : group.length)
      await fileNote(note.id,id,position)
      setFolder(id); setBefore(next)
    })
  }
  function upload(page: string, files: File[], point: {x:number; y:number}, select: (id: string) => void) {
    void action(async () => {
      for (const [i,file] of files.entries()) {
        const image = await uploadPhoto(user,note.id,file)
        canvas.setImages(rows => [...rows,image])
        const bounds = fit({x:point.x+i*24,y:point.y+i*24,w:320,h:240})
        const id = crypto.randomUUID()
        canvas.edit(page,p => ({...p,doc:{...p.doc,blocks:[...p.doc.blocks,
          {type:'image',id,imageId:image.id,...bounds}]}}))
        select(id)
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
  function go(id: string) {
    setCurrentId(id)
    requestAnimationFrame(() => document.getElementById('page-' + id)?.scrollIntoView({
      block:'start',inline:'start',behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    }))
  }
  const keepPageVisible = useEffectEvent(() => {
    if (current) document.getElementById('page-' + current.id)?.scrollIntoView({block:'start',inline:'start',behavior:'instant'})
  })
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1025px)')
    function visibleDesktopPage() {
      if (!desktop.matches || !track.current) return
      const pages = Array.from(track.current.children)
      const visible = pages.find(p => p.getBoundingClientRect().bottom > window.innerHeight * .35)
      if (visible) setCurrentId(visible.id.slice(5))
    }
    window.addEventListener('scroll',visibleDesktopPage,{passive:true})
    desktop.addEventListener('change',keepPageVisible)
    return () => {
      window.removeEventListener('scroll',visibleDesktopPage)
      desktop.removeEventListener('change',keepPageVisible)
    }
  }, [])
  function addPage() {
    void action(async () => {
      const rows = canvas.latest.current
      const page = blankPage(note.id,(rows.at(-1)?.position ?? 0) + 1)
      canvas.replacePages([...rows,page])
      go(page.id)
      await canvas.flush()
    })
  }
  function removePage() {
    if (!current || !window.confirm('Delete page ' + (index+1) + ' and its blocks and photos?')) return
    void action(async () => {
      const ids = current.doc.blocks.flatMap(b => b.type === 'image' ? [b.imageId] : [])
      await executeDeletion(imageDeletionActions(canvas.images.filter(i => ids.includes(i.id))))
      canvas.setImages(rows => rows.filter(i => !ids.includes(i.id)))
      const remaining = canvas.latest.current.filter(p => p.id !== current.id)
      if (remaining.length) {
        canvas.replacePages(remaining)
        go(remaining[Math.min(index,remaining.length-1)].id)
      } else {
        // Keep a blank sheet so a later open cannot re-import deleted legacy content.
        canvas.edit(current.id,p => ({...p,paper:'lined',doc:{blocks:[],ink:[]}}))
      }
      await canvas.flush()
    })
  }
  return <article className="canvas-note" aria-label="Note paper" inert={busy} style={{'--book-font':font} as CSSProperties}>
    <div className="canvas-bar">{current && <nav aria-label="Page navigation">
      <button aria-label="Previous page" disabled={!index} onClick={() => go(canvas.pages[index-1].id)}>‹</button>
      <span>Page {index+1} of {canvas.pages.length}</span>
      <button aria-label="Next page" disabled={index+1 === canvas.pages.length} onClick={() => go(canvas.pages[index+1].id)}>›</button>
    </nav>}<small role="status">{canvas.status}</small><Settings label="Note settings">
      {current && <>
        <label>Paper for page {index+1}<select value={current.paper} onChange={e => {
          const paper = e.target.value as Paper
          canvas.edit(current.id,p => ({...p,paper}))
        }}>{['lined','grid','dotted','blank'].map(p => <option key={p}>{p}</option>)}</select></label>
        <label>Notebook font<select value={font} onChange={e => {
          localStorage.setItem(fontKey,e.target.value); setFont(e.target.value)
        }}>{['Lora','Assistant','JetBrains Mono'].map(f => <option key={f}>{f}</option>)}</select></label>
        <button onClick={e => { e.currentTarget.closest('dialog')?.close(); addPage() }}>New page</button>
        <button onClick={e => { e.currentTarget.closest('dialog')?.close(); removePage() }}>Delete page {index+1}</button>
      </>}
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
    {actionError && <p role="alert">{actionError}</p>}
    {canvas.error && <p role="alert">{canvas.error} {canvas.conflict
      ? <button onClick={() => { setActionError(''); canvas.reload() }}>Reload saved note</button>
      : <button onClick={canvas.retry}>Retry</button>}</p>}
    <div className="page-track" ref={track} onScroll={e => {
      const el = e.currentTarget
      if (el.scrollWidth > el.clientWidth) {
        const visible = canvas.pages[Math.round(el.scrollLeft / el.clientWidth)]
        if (visible) setCurrentId(visible.id)
      }
    }}>
    {canvas.pages.map(page => <PageCanvas key={page.id} activate={() => setCurrentId(page.id)} page={page} images={canvas.images} removeImage={removeImage}
      upload={(files,point,select) => upload(page.id,files,point,select)} edit={change => canvas.edit(page.id,change)} />)}
    </div>
  </article>
}
