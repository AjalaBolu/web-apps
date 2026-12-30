import type { JSONContent } from '@tiptap/react'
export type RichNode = JSONContent

export interface Bounds { x: number; y: number; w: number; h: number }
type Frame = Bounds & { id: string }
export type TextBlock = Frame & { type: 'text'; title?: boolean; content: RichNode }
export type Block = TextBlock
  | (Frame & { type: 'image'; imageId: string })
  | (Frame & { type: 'code'; code: string })
export type Paper = 'lined' | 'grid' | 'dotted' | 'blank'
export interface Page {
  id: string
  note_id: string
  position: number
  paper: Paper
  doc: { blocks: Block[]; ink: never[] }
}
