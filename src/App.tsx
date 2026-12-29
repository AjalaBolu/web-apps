import { supabase } from './lib/supabase'

function App() {
  return (
    <main>
      <h1>Notes</h1>
      <p>Your notebook app scaffold is ready.</p>
      <p role="status">
        {supabase
          ? 'Supabase client configured.'
          : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env, then restart the dev server.'}
      </p>
    </main>
  )
}

export default App
