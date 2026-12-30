import type { Topic } from '../types/rows'
import { db, listRows } from './client'

const fields = 'id,title,notebook_id,parent_id,position'
export const listTopics = () => listRows<Topic>('topics', fields)

export async function saveTopic(values: Omit<Topic, 'id'>, id?: string) {
  const table = db().from('topics')
  const query = id ? table.update(values).eq('id', id) : table.insert(values)
  return (await query.select(fields).single<Topic>().throwOnError()).data
}

export async function deleteTopic(id: string) {
  await db().from('topics').delete().eq('id', id).select('id').single().throwOnError()
}
