// Run in the dev proof's browser console on a fresh fixture. Reload afterwards.
export async function checkFlowProof() {
  if (location.pathname !== '/flow-proof') throw new Error('Open /flow-proof first')
  const paper = document.querySelector('.proof-paper')
  const editor = paper.querySelector('[contenteditable=true]').editor
  const output = document.querySelector('output')
  const assert = (value, message) => { if (!value) throw new Error(message) }
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const healthy = async () => {
    await settle()
    assert(!output.textContent, output.textContent)
  }
  const original = JSON.stringify(editor.getJSON())
  const marker = () => editor.view.dom.querySelector('.proof-gap')
  const initial = marker()
  assert(paper.dataset.sheets === '3' && initial, 'Expected fresh three-sheet fixture')
  assert(initial.previousSibling.textContent.endsWith(' '), 'Initial seam divides a word')
  const pos = editor.view.posAtDOM(initial, 0)
  editor.commands.setTextSelection({from: pos - 3, to: pos + 3})
  const selected = editor.state.selection.toJSON()
  const style = document.createElement('style')
  document.head.append(style)
  try {
    // The former body-level mirror missed editor-only typography and rounded widths.
    style.textContent = '.tiptap { width: 671.375px; letter-spacing: .35px; text-rendering: optimizeLegibility }'
    window.dispatchEvent(new Event('resize'))
    await healthy()
    assert(JSON.stringify(editor.state.selection.toJSON()) === JSON.stringify(selected), 'Selection moved')
    const mirror = document.querySelector('.proof-measure')
    assert(mirror.getBoundingClientRect().width === editor.view.dom.getBoundingClientRect().width, 'Width mismatch')
    assert(getComputedStyle(mirror).letterSpacing === getComputedStyle(editor.view.dom).letterSpacing, 'Tracking mismatch')

    editor.commands.insertContent('Downstream water. '.repeat(100))
    await healthy()
    const expanded = JSON.stringify(editor.getJSON())
    assert(Number(paper.dataset.sheets) > 3, 'Insertion should push text forward')
    assert(editor.commands.undo(), 'Expected an undoable insertion')
    await healthy()
    assert(JSON.stringify(editor.getJSON()) === original && !editor.can().undo(), 'Extra edit or history entry')
    assert(paper.dataset.sheets === '3', 'Deletion should pull text back to three sheets')
    assert(editor.commands.redo(), 'Expected redo')
    await healthy()
    assert(JSON.stringify(editor.getJSON()) === expanded, 'Redo changed content')
    editor.commands.undo()
    await healthy()

    // Deliberately invalidate only the measurement. The proof must stop
    // before leaving an incorrect boundary on screen.
    style.textContent = '.proof-measure p { word-break: break-all }'
    window.dispatchEvent(new Event('resize'))
    await settle()
    const [heading, ...body] = output.textContent.split('\n')
    assert(heading.includes('lines'), 'Missing line failure')
    const diagnostic = JSON.parse(body.join('\n'))
    assert(diagnostic.lines.firstDifference && diagnostic.userAgent &&
      diagnostic.fonts.Lora && diagnostic.fonts['JetBrains Mono'], 'Incomplete diagnostics')
    assert(!marker() && !editor.isEditable, 'Failed seam is still active')
    return diagnostic
  } finally {
    style.remove()
  }
}
