import { db } from './client'
import type { Page } from '../types/pages'

interface NoteContent {
  title: string
  body_text: string
  edit_revision: string
  has_flow: boolean
  pages: Page[]
}

export async function readNoteContent(note: string) {
  const { data } = await db().rpc('read_note_content', { p_note_id: note }).throwOnError()
  const snapshot = data as NoteContent | null
  if (!snapshot) throw new Error('Note unavailable')
  return snapshot
}

export async function saveNoteContent(note: string, revision: string, pages: Page[],
  values: { title: string; body_text: string }) {
  const { data } = await db().rpc('save_note_content', {
    p_note_id: note,
    p_expected_revision: revision,
    p_title: values.title,
    p_body_text: values.body_text,
    p_pages: pages,
  }).throwOnError()
  if (typeof data !== 'string') throw new Error('Save did not return a revision')
  return data
}
