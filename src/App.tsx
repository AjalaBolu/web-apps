import { authLinkMessage } from './lib/authLink'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Workspace from './pages/Workspace'

export default function App() {
  // Undefined until Supabase restores the saved session on page load.
  const [session, setSession] = useState<Session | null>()
  const [message, setMessage] = useState('')

  useEffect(() => {
    const listener = supabase?.auth.onAuthStateChange((_event, current) => {
      setSession(current)
      setMessage('')
    })
    return () => listener?.data.subscription.unsubscribe()
  }, [])

  async function signOut() {
    try {
      const result = await supabase?.auth.signOut({ scope: 'local' })
      if (result?.error) setMessage(result.error.message)
    } catch {
      setMessage('Could not sign out. Try again.')
    }
  }

  return (
    <main>
      <h1>Notes</h1>
      {authLinkMessage && <p role="status">{authLinkMessage}</p>}
      {!supabase ? <p>Add the Supabase settings to .env and restart the dev server.</p>
        : session === undefined ? <p role="status">Loading…</p>
        : !session ? <Login client={supabase} />
        : <>
            <header className="account"><span>{session.user.email}</span><button onClick={signOut}>Sign out</button></header>
            <Workspace key={session.user.id} user={session.user.id} />
            {message && <p role="alert">{message}</p>}
          </>}
    </main>
  )
}
