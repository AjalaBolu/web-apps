import type { Block, Bounds, Page, RichNode, TextBlock } from '../types/pages'
import type { Note } from '../types/rows'

export const width = 800
export const height = 1100
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export function pagePoint(clientX: number, clientY: number, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return { x: clamp((clientX - rect.left) * width / rect.width, 0, width),
    y: clamp((clientY - rect.top) * height / rect.height, 0, height) }
}
export function fit(frame: Bounds): Bounds {
  const w = clamp(frame.w, 80, width), h = clamp(frame.h, 54, height)
  return { w, h, x: clamp(frame.x, 0, width - w), y: clamp(frame.y, 0, height - h) }
}
export function ordered(pages: Page[]) {
  return [...pages].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
}
export function nodeText(node: RichNode): string {
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'hardBreak') return '\n'
  const inline = ['paragraph', 'heading', 'codeBlock'].includes(node.type ?? '')
  return (node.content ?? []).map(nodeText).join(inline ? '' : '\n')
}
export function plainText(doc: Page['doc']) {
  return [...doc.blocks].sort((a,b) => a.y - b.y || a.x - b.x)
    .map(b => b.type === 'text' ? nodeText(b.content) : b.type === 'code' ? b.code : '')
    .filter(Boolean).join('\n')
}
export function summary(pages: Page[]) {
  const sorted = ordered(pages)
  const title = sorted.flatMap(p => p.doc.blocks).find((b): b is TextBlock => b.type === 'text' && !!b.title)
  return { title: (title && nodeText(title.content).trim()) || 'Untitled note',
    body_text: sorted.map(p => plainText(p.doc)).filter(Boolean).join('\n') }
}
export function textBlock(text: string, bounds: Bounds, title = false): TextBlock {
  const content = text.split(/\r?\n/).map(line => ({
    type: title ? 'heading' : 'paragraph', ...(title && { attrs: { level: 1 } }),
    content: line ? [{ type: 'text', text: line }] : [],
  }))
  return { id: crypto.randomUUID(), type: 'text', ...fit(bounds), title, content: { type: 'doc', content } }
}
export function blankPage(note_id: string, position: number): Page {
  return { id: crypto.randomUUID(), note_id, position, paper: 'lined', doc: { blocks: [], ink: [] } }
}
export function firstPage(note: Note, images: { id: string }[]): Page {
  const blocks: Block[] = [
    textBlock(note.title, { x: 55, y: 40, w: 680, h: 92 }, true),
    textBlock(note.body_text, { x: 55, y: 145, w: 680, h: images.length ? 340 : 420 }),
  ]
  const cols = Math.max(1, Math.ceil(Math.sqrt(images.length)))
  const cell = 680 / cols, row = Math.min(240, 550 / Math.ceil(images.length / cols))
  images.forEach((image, i) => blocks.push({ id: crypto.randomUUID(), type: 'image', imageId: image.id,
    x: 55 + i % cols * cell, y: 500 + Math.floor(i / cols) * row, w: cell * .96, h: row * .96 }))
  // A stable first-page key makes concurrent first opens converge on one import.
  return { ...blankPage(note.id, 1), id: note.id, doc: { blocks, ink: [] } }
}
