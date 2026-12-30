import type { Note } from '../types/rows'
import { db, listRows } from './client'

const fields = 'id,title,body_text,notebook_id,topic_id,position'
export const listNotes = () => listRows<Note>('notes', fields)

export async function saveNote(values: Omit<Note, 'id'>, id?: string) {
  const table = db().from('notes')
  const query = id ? table.update(values).eq('id', id) : table.insert(values)
  return (await query.select(fields).single<Note>().throwOnError()).data
}

export async function deleteNote(id: string) {
  await db().from('notes').delete().eq('id', id).select('id').single().throwOnError()
}

export async function setNotePosition(id: string, position: number) {
  await db().from('notes').update({ position }).eq('id', id).select('id').single().throwOnError()
}

export async function fileNote(id: string, topic_id: string | null, position: number) {
  await db().from('notes').update({ topic_id, position }).eq('id', id).select('id').single().throwOnError()
}
