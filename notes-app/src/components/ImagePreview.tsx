import { useEffect, useState } from 'react'
import { previewSeconds, signedPreview, type NoteImage } from '../api/images'

function message(e: unknown) {
  return e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Request failed.'
}

export default function Preview({ image, number }: { image: NoteImage; number: number }) {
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
