import { db } from './client'
import type { DeleteAction } from '../lib/deletion'

export interface NoteImage { id: string; note_id: string; storage_path: string }
const bucket = () => db().storage.from('note-images')
export const previewSeconds = 3600
const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export async function validatePhoto(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error(file.name + ': maximum size is 10 MB.')
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const starts = (...prefix: number[]) => prefix.every((n, i) => bytes[i] === n)
  const signature = starts(255, 216, 255) ? 'image/jpeg'
    : starts(137, 80, 78, 71, 13, 10, 26, 10) ? 'image/png'
    : starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP' ? 'image/webp' : ''
  if (!signature || signature !== file.type) throw new Error(file.name + ': choose a JPEG, PNG, or WebP image.')
}

export async function imagesForNotes(ids: string[]) {
  const images: NoteImage[] = []
  // Bound both the URL length and the number of rows in each response.
  for (let i = 0; i < ids.length; i += 50) {
    for (let start = 0; ; start += 500) {
      const { data } = await db().from('note_images').select('id,note_id,storage_path')
        .in('note_id', ids.slice(i, i + 50)).order('created_at').order('id')
        .range(start, start + 499).returns<NoteImage[]>().throwOnError()
      images.push(...data)
      if (data.length < 500) break
    }
  }
  return images
}

async function removeObject(path: string) {
  const { error } = await bucket().remove([path])
  if (error) throw error
}

export async function uploadPhoto(user: string, note: string, file: File) {
  await validatePhoto(file)
  const random = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  const path = user + '/' + note + '/' + random + '.' + extensions[file.type]
  const upload = await bucket().upload(path, file, { contentType: file.type, upsert: false })
  if (upload.error) throw upload.error
  const { data, error } = await db().from('note_images').insert({ note_id: note, storage_path: path, kind: 'original' }).select('id,note_id,storage_path').single<NoteImage>()
  if (error) {
    // A lost response can follow a successful insert. Check before undoing the upload.
    const check = await db().from('note_images').select('id,note_id,storage_path').eq('storage_path', path).maybeSingle<NoteImage>()
    if (check.error) throw new Error('Could not verify the photo record for ' + path + '. Refresh before retrying.')
    if (check.data) return check.data
    try { await removeObject(path) } catch {
      throw new Error('Photo record failed and storage cleanup failed for ' + path + ': ' + error.message)
    }
    throw error
  }
  return data
}

export function imageDeletionActions(images: NoteImage[]): DeleteAction[] {
  return [
    ...images.map(image => ({ label: 'file ' + image.storage_path, remove: () => removeObject(image.storage_path) })),
    ...images.map(image => ({ label: 'photo record ' + image.id, remove: async () => {
      await db().from('note_images').delete().eq('id', image.id).select('id').single().throwOnError()
    } })),
  ]
}

export async function signedPreview(path: string) {
  const { data, error } = await bucket().createSignedUrl(path, previewSeconds)
  if (error) throw error
  return data.signedUrl
}
