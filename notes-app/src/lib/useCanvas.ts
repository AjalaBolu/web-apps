import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createPage, listPages, saveSummary, updatePage } from '../api/pages'
import { imagesForNotes } from '../api/images'
import type { NoteImage } from '../api/images'
import type { Note } from '../types/rows'
import type { Page } from '../types/pages'
import { firstPage, summary } from './canvas'

export const errorMessage = (e: unknown) =>
  e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e)

export function useCanvas(initial: Note) {
  const [note] = useState(initial)
  const [pages, setPages] = useState<Page[]>([])
  const [images, setImages] = useState<NoteImage[]>([])
  const [status, setStatus] = useState('Loading…')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const latest = useRef<Page[]>([])
  const dirty = useRef(new Set<string>())
  const pending = useRef(false)
  const writer = useRef<Promise<void> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function display(next: Page[]) { latest.current = next; setPages(next) }
  async function flush(): Promise<void> {
    clearTimeout(timer.current)
    if (writer.current) return writer.current
    if (!pending.current) return
    writer.current = (async () => {
      while (pending.current) {
        const batch = [...dirty.current]
        dirty.current.clear()
        pending.current = false
        const snapshot = latest.current
        try {
          for (const id of batch) {
            const page = snapshot.find(p => p.id === id)
            if (page) await updatePage(page)
          }
          // Read all stored pages so edits to another page are included in search.
          await saveSummary(note.id, summary(await listPages(note.id)))
        } catch (e) {
          batch.forEach(id => dirty.current.add(id))
          pending.current = true
          setStatus('Unsaved')
          setError(errorMessage(e))
          throw e
        }
      }
      setStatus('Saved')
    })().finally(() => { writer.current = null })
    return writer.current
  }
  function schedule() {
    pending.current = true
    setError('')
    setStatus('Saving…')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush().catch(() => {}) }, 450)
  }
  function edit(id: string, change: (page: Page) => Page) {
    display(latest.current.map(p => p.id === id ? change(p) : p))
    dirty.current.add(id)
    schedule()
  }
  const reconcile = useEffectEvent(schedule)
  const finish = useEffectEvent(flush)
  useEffect(() => {
    let active = true
    async function load() {
      const [stored, photos] = await Promise.all([listPages(note.id), imagesForNotes([note.id])])
      if (!active) return
      let rows = stored
      if (!rows.length) {
        const page = firstPage(note, photos)
        try { await createPage(page); rows = [page] } catch (e) {
          if ((e as {code?: string}).code !== '23505') throw e
          rows = await listPages(note.id)
        }
      }
      if (!active) return
      setImages(photos)
      display(rows)
      const projection = summary(rows)
      if (stored.length && (note.title !== projection.title || note.body_text !== projection.body_text)) reconcile()
      else setStatus('Saved')
    }
    void load().catch(e => { if (active) { setError(errorMessage(e)); setStatus('Could not open pages') } })
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current || writer.current) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', warn)
    return () => { active = false; window.removeEventListener('beforeunload', warn); void finish().catch(() => {}) }
  }, [note, attempt])
  return { pages, images, setImages, status, error, setError, edit, flush, latest, display, schedule,
    retry: () => { setError(''); if (pages.length) schedule(); else setAttempt(n => n + 1) } }
}
