import type { Notebook } from '../types/rows'

export default function NotebookList({ books, open }: {
  books: Notebook[]; open: (id: string) => void
}) {
  return <section className="library"><h2>Notebooks</h2>
    {books.length === 0 && <p>No notebooks yet.</p>}
    <div className="covers">{books.map(b => <button className="cover" key={b.id} onClick={() => open(b.id)}><span>{b.title}</span></button>)}</div>
  </section>
}
