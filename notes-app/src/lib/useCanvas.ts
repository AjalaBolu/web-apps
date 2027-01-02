import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { readNoteContent, saveNoteContent } from '../api/pages'
import { imagesForNotes } from '../api/images'
import type { NoteImage } from '../api/images'
import type { Note } from '../types/rows'
import type { Page } from '../types/pages'
import { firstPage, summary } from './canvas'

export const errorMessage = (e: unknown) =>
  e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e)

const conflictMessage = 'This note changed on another device. Your edits are still here.'
const isConflict = (e: unknown) =>
  e && typeof e === 'object' && 'code' in e && e.code === 'PT409'

export function useCanvas(note: Note) {
  const [pages, setPages] = useState<Page[]>([])
  const [images, setImages] = useState<NoteImage[]>([])
  const [status, setStatus] = useState('Loading…')
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const latest = useRef<Page[]>([])
  const revision = useRef<string | null>(null)
  const blocked = useRef(false)
  const pending = useRef(false)
  const writer = useRef<Promise<void> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function display(next: Page[]) { latest.current = next; setPages(next) }

  async function flush(): Promise<void> {
    clearTimeout(timer.current)
    if (writer.current) return writer.current
    if (blocked.current) throw new Error(conflictMessage)
    if (!pending.current || revision.current === null) return
    writer.current = (async () => {
      // Each batch uses the revision of the snapshot it was based on.
      while (pending.current && revision.current !== null) {
        const snapshot = latest.current
        pending.current = false
        try {
          revision.current = await saveNoteContent(note.id, revision.current, snapshot, summary(snapshot))
        } catch (e) {
          pending.current = true
          if (isConflict(e)) {
            blocked.current = true
            setConflict(true)
          }
          setStatus('Unsaved')
          setError(blocked.current ? conflictMessage : errorMessage(e))
          throw e
        }
      }
      setStatus('Saved')
    })().finally(() => { writer.current = null })
    return writer.current
  }

  function schedule() {
    pending.current = true
    if (blocked.current) return
    setError('')
    setStatus('Saving…')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush().catch(() => {}) }, 450)
  }

  function replacePages(next: Page[]) {
    display(next)
    schedule()
  }

  function edit(id: string, change: (page: Page) => Page) {
    replacePages(latest.current.map(p => p.id === id ? change(p) : p))
  }

  function reload() {
    if (blocked.current && !window.confirm('Discard your edits and reload the saved note?')) return
    clearTimeout(timer.current)
    blocked.current = false
    pending.current = false
    revision.current = null
    display([])
    setConflict(false)
    setError('')
    setStatus('Loading…')
    setAttempt(n => n + 1)
  }

  const reconcile = useEffectEvent(schedule)
  const finish = useEffectEvent(flush)
  useEffect(() => {
    let active = true
    async function load() {
      let [stored, photos] = await Promise.all([readNoteContent(note.id), imagesForNotes([note.id])])
      if (!active) return
      if (stored.has_flow) throw new Error('This note requires the flow editor.')
      if (!stored.pages.length) {
        const seed = firstPage({ ...note, title: stored.title, body_text: stored.body_text }, photos)
        const projection = summary([seed])
        try {
          const edit_revision = await saveNoteContent(note.id, stored.edit_revision, [seed], projection)
          stored = { ...stored, ...projection, edit_revision, pages: [seed] }
        } catch (e) {
          if (!isConflict(e)) throw e
          // There is no local draft yet. Read the first sheet another session created.
          stored = await readNoteContent(note.id)
          if (stored.has_flow || !stored.pages.length) throw e
        }
      }
      if (!active) return
      revision.current = stored.edit_revision
      setImages(photos)
      display(stored.pages)
      const projection = summary(stored.pages)
      if (stored.title !== projection.title || stored.body_text !== projection.body_text) reconcile()
      else setStatus('Saved')
    }
    void load().catch(e => { if (active) { setError(errorMessage(e)); setStatus('Could not open pages') } })
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current || writer.current) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', warn)
    return () => { active = false; window.removeEventListener('beforeunload', warn); void finish().catch(() => {}) }
  }, [note, attempt])

  return { pages, images, setImages, status, error, conflict, edit, flush, latest, replacePages, reload,
    retry: () => { if (latest.current.length) schedule(); else reload() } }
}
