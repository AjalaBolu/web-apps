import { setNotePosition } from '../api/notes'
import type { Note } from '../types/rows'
import { positionBetween } from './position'

// Siblings are in display order and exclude the note being moved.
export async function placeNote(siblings: Note[], index: number) {
  const between = (positions: number[]) => positionBetween(positions[index - 1] ?? null, positions[index] ?? null)
  const position = between(siblings.map(n => n.position))
  if (position !== null) return position

  const spaced = siblings.map((_, i) => (i + 1) * 1024)
  // Expand from the right, then shrink from the left to preserve sibling order.
  for (let i = siblings.length - 1; i >= 0; i--) {
    if (siblings[i].position < spaced[i]) await setNotePosition(siblings[i].id, spaced[i])
  }
  for (let i = 0; i < siblings.length; i++) {
    if (siblings[i].position > spaced[i]) await setNotePosition(siblings[i].id, spaced[i])
  }
  return between(spaced)!
}
