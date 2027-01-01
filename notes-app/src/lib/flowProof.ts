import type { Node as DocumentNode } from '@tiptap/pm/model'

export function extractFlowText(doc: DocumentNode) {
  const blocks: string[] = []
  doc.descendants(node => {
    if (node.type.name === 'horizontalRule') blocks.push('\f')
    if (!node.isTextblock) return true
    blocks.push(node.textBetween(0, node.content.size, '', '\n'))
    return false
  })
  return blocks.join('\n')
}

// DOM Range and ProseMirror both count UTF-16 units. A hard break takes one
// position even though it has no text node in the browser.
export function textPositions(block: DocumentNode, start: number) {
  const positions: number[] = []
  block.forEach((child, offset) => {
    if (child.isText) {
      for (let i = 0; i < child.nodeSize; i++) positions.push(start + 1 + offset + i)
    }
  })
  return positions
}
