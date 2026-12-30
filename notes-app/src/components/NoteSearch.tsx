import { useState } from 'react'
import type { Note, Notebook } from '../types/rows'

export default function NoteSearch({ notes, books, open }: {
  notes: Note[]; books: Notebook[]; open: (note: Note) => void
}) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const results = term ? notes.filter(note => note.title.toLowerCase().includes(term)
    || note.body_text.toLowerCase().includes(term)) : []
  return <section className="stack">
    <label>Search all notes<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
    {term && <><p role="status">{results.length} matching {results.length === 1 ? 'note' : 'notes'}</p>
      {results.map(note => <button key={note.id} onClick={() => open(note)}>
        {note.title} · {books.find(book => book.id === note.notebook_id)?.title}
      </button>)}</>}
  </section>
}
