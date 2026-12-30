import { db } from './client'
import type { Page } from '../types/pages'

const fields = 'id,note_id,position,paper,doc'

export async function listPages(note: string) {
  const rows: Page[] = []
  for (let start = 0; ; start += 500) {
    const { data } = await db().from('note_pages').select(fields).eq('note_id', note)
      .order('position').order('id').range(start, start + 499).returns<Page[]>().throwOnError()
    rows.push(...data)
    if (data.length < 500) return rows
  }
}

export async function createPage(page: Page) {
  await db().from('note_pages').insert(page).throwOnError()
}

export async function updatePage(page: Page) {
  await db().from('note_pages').update({ paper: page.paper, doc: page.doc })
    .eq('id', page.id).select('id').single().throwOnError()
}

export async function deletePage(id: string) {
  await db().from('note_pages').delete().eq('id', id).throwOnError()
}

export async function saveSummary(note: string, values: {title: string; body_text: string}) {
  await db().from('notes').update(values).eq('id', note).select('id').single().throwOnError()
}
