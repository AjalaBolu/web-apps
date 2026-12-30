import type { Notebook } from '../types/rows'
import { db, listRows } from './client'

const fields = 'id,title'
export const listNotebooks = () => listRows<Notebook>('notebooks', fields)

export async function saveNotebook(values: Omit<Notebook, 'id'>, id?: string) {
  const table = db().from('notebooks')
  const query = id ? table.update(values).eq('id', id) : table.insert(values)
  return (await query.select(fields).single<Notebook>().throwOnError()).data
}

export async function deleteNotebook(id: string) {
  await db().from('notebooks').delete().eq('id', id).select('id').single().throwOnError()
}
