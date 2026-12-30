import type { Notebook } from '../types/rows'

export default function NotebookList({ books, open, create }: {
  books: Notebook[]; open: (id: string) => void; create: () => void
}) {
  return <section className="library"><header><h2>Notebooks</h2>
    <button onClick={create}>New notebook</button></header>
    {books.length === 0 && <p>No notebooks yet.</p>}
    <div className="covers">{books.map(b => <button className="cover" key={b.id} onClick={() => open(b.id)}><span>{b.title}</span></button>)}</div>
  </section>
}
