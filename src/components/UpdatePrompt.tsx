/// <reference types="vite-plugin-pwa/react" />
import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export default function UpdatePrompt() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const { needRefresh: [available, setAvailable], updateServiceWorker } = useRegisterSW({
    onRegisteredSW: (_, reg) => setRegistration(reg),
  })
  useEffect(() => {
    const check = () => {
      if (!document.hidden && navigator.onLine) void registration?.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    const timer = setInterval(check, 60 * 60 * 1000)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [registration])

  if (!available) return null
  return <aside className="update-prompt" aria-label="App update">
    <strong role="status">Update available</strong>
    <span>Save any edits before reloading.</span>
    <div className="actions"><button onClick={() => void updateServiceWorker(true)}>Reload now</button>
      <button onClick={() => setAvailable(false)}>Later</button></div>
  </aside>
}
