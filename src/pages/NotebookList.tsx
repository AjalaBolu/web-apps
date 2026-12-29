import type { Notebook } from '../types/rows'

export default function NotebookList({ books, open, create }: {
  books: Notebook[]; open: (id: string) => void; create: () => void
}) {
  return <section className="stack"><h2>Notebooks</h2>
    <button onClick={create}>New notebook</button>
    {books.length === 0 && <p>No notebooks yet.</p>}
    {books.map(b => <button key={b.id} onClick={() => open(b.id)}>{b.title}</button>)}
  </section>
}
