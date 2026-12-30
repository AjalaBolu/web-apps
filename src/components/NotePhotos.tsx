import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { imagesForNotes, imageDeletionActions, previewSeconds, signedPreview, uploadPhoto, type NoteImage } from '../api/images'
import { executeDeletion } from '../lib/deletion'

function message(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Request failed.'
}

function Preview({ image, number }: { image: NoteImage; number: number }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    let expires = 0
    let timer: ReturnType<typeof setTimeout>
    let fetching = false
    async function renew() {
      if (fetching) return
      fetching = true
      clearTimeout(timer)
      try {
        const next = await signedPreview(image.storage_path)
        if (!active) return
        setUrl(next)
        setError('')
        expires = Date.now() + (previewSeconds - 60) * 1000
        timer = setTimeout(renew, expires - Date.now())
      } catch (e) {
        if (active) { setError(message(e)); timer = setTimeout(renew, 60000) }
      } finally { fetching = false }
    }
    function resume() {
      if (!document.hidden && Date.now() >= expires) void renew()
    }
    void renew()
    document.addEventListener('visibilitychange', resume)
    return () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange', resume) }
  }, [image.storage_path, revision])
  return error ? <p role="alert">{error} <button type="button" onClick={() => setRevision(n => n + 1)}>Retry preview</button></p>
    : url ? <img src={url} alt={'Page photo ' + number} onError={() => setError('Photo preview could not load.')} />
    : <p>Loading photo…</p>
}

export default function NotePhotos({ user, note, busy, setBusy, tools }: {
  tools: HTMLDivElement | null; user: string; note: string; busy: boolean; setBusy: (busy: boolean) => void
}) {
  const [images, setImages] = useState<NoteImage[]>([])
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const camera = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let active = true
    imagesForNotes([note]).then(rows => { if (active) setImages(rows) })
      .catch(e => { if (active) setError(message(e)) })
    return () => { active = false }
  }, [note, revision])

  async function change(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await fn() } catch (e) { setError(message(e)) }
    finally { setRevision(n => n + 1); setBusy(false) }
  }
  function selected(input: HTMLInputElement) {
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (files.length) void change(async () => {
      for (const file of files) await uploadPhoto(user, note, file)
    })
  }
  return <section className="stack photos" aria-label="Page photos">
    {tools && createPortal(<>
    <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={e => selected(e.target)} />
    <input ref={picker} hidden type="file" accept="image/*" multiple onChange={e => selected(e.target)} />
    <div className="actions">
      <button type="button" disabled={busy} onClick={() => camera.current?.click()}>Take photo</button>
      <button type="button" disabled={busy} onClick={() => picker.current?.click()}>Choose photos</button>
    </div>
    {images.map((image, i) => <button key={image.id} type="button" disabled={busy} onClick={() => {
        if (window.confirm('Remove page photo ' + (i + 1) + '?')) void change(() => executeDeletion(imageDeletionActions([image])))
      }}>Remove photo {i + 1}</button>)}
    {busy && <p role="status">Updating photos…</p>}
    {error && <p role="alert">{error}</p>}
    </>, tools)}
    <div className="thumbnails">{images.map((image, i) => <figure key={image.id}>
      <Preview image={image} number={i + 1} />
    </figure>)}</div>
  </section>
}
