import { supabase } from '../lib/supabase'

export function db() {
  if (!supabase) throw new Error('Supabase configuration is missing.')
  return supabase
}

// Fetch every page so larger notebooks remain complete.
export async function listRows<T>(table: string, fields: string): Promise<T[]> {
  const rows: T[] = []
  for (let start = 0; ; start += 500) {
    const { data } = await db().from(table).select(fields).order('id')
      .range(start, start + 499).returns<T[]>().throwOnError()
    rows.push(...data)
    if (data.length < 500) return rows
  }
}
