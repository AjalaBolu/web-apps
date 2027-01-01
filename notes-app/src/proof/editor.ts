import { Editor, Extension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { DOMSerializer } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { width as sheetWidth, height as sheetHeight } from '../lib/canvas'
import { extractFlowText, textPositions } from '../lib/flowProof'
import '../styles/index.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import './paper.css'

const root = document.getElementById('root')!
root.innerHTML = '<div class="proof-frame"><div class="proof-paper"><div id="writing"></div></div></div><output role="status"></output>'
const paper = root.querySelector<HTMLElement>('.proof-paper')!
const status = root.querySelector('output')!
const mirror = document.createElement('div')
mirror.className = 'proof-text ProseMirror proof-measure'
mirror.inert = true
document.body.append(mirror)

const key = new PluginKey<DecorationSet>('proof-boundaries')
const boundaries = Extension.create({
  name: 'sheetBoundaries',
  addProseMirrorPlugins: () => [new Plugin({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, previous) => tr.getMeta(key) ?? previous.map(tr.mapping, tr.doc),
    },
    props: { decorations: state => key.getState(state) },
  })],
})
const p = (text: string) => ({ type: 'paragraph', content: [{type: 'text', text}] })
const fixture = {
  type: 'doc', content: [
    { type: 'bulletList', content: ['Graph paper', 'Pencil'].map(s => ({type: 'listItem', content: [p(s)]})) },
    p(Array.from({length: 22}, (_, i) => `Reading ${i + 1} records a quiet tide.`).join(' ')),
    {type: 'codeBlock', content: [{type: 'text', text: Array.from({length: 10}, (_, i) =>
      `  log(tide[${i}])`).join('\n')}]},
    {type: 'horizontalRule'}, {type: 'paragraph'},
  ],
}

let frame = 0
let ready = false
let stopped = false
function schedule() {
  if (ready && !frame && !stopped) frame = requestAnimationFrame(layout)
}
const editor = new Editor({
  element: document.getElementById('writing')!, extensions: [StarterKit, boundaries], content: fixture,
  editorProps: { attributes: {class: 'proof-text', 'aria-label': 'Pagination proof'} },
  onUpdate: schedule,
})
editor.view.dom.addEventListener('compositionend', schedule)
window.addEventListener('resize', schedule)
window.visualViewport?.addEventListener('resize', schedule)

const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'})
const rows = 19
const interval = 52
type Line = { pos: number, row: number, section: number, blockStart: boolean }

// Read actual grapheme boxes. The mirror has the same block structure and
// type metrics, but contains neither editing widgets nor an editor instance.
function readLines(surface: HTMLElement, scale: number) {
  const blocks = [...surface.querySelectorAll<HTMLElement>('p, pre, h1, h2, h3, h4, h5, h6')]
  const lines: Line[] = []
  let section = 0
  let index = 0
  const bounds = surface.getBoundingClientRect()
  const top = bounds.top
  let insidePaper = true
  editor.state.doc.descendants((block, pos) => {
    if (block.type.name === 'horizontalRule') section++
    if (!block.isTextblock) return true
    const el = blocks[index++]
    const positions = textPositions(block, pos)
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let offset = 0
    let lastY = -Infinity
    const add = (position: number, y: number) => {
      if (Math.abs(y - lastY) > 1) {
        lines.push({pos: position, row: (y - top) / scale, section, blockStart: position === pos + 1})
        lastY = y
      }
    }
    const range = document.createRange()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent!
      for (const {index: i, segment} of segmenter.segment(value)) {
        range.setStart(node, i)
        range.setEnd(node, i + segment.length)
        const box = range.getBoundingClientRect()
        if (surface === editor.view.dom) {
          const y = (box.top - top) / scale + interval
          const bottom = y + box.height / scale
          const sheetBottom = (Math.floor(y / sheetHeight) + 1) * sheetHeight
          if (box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
              bottom > sheetBottom || bottom > paper.offsetHeight) insidePaper = false
        }
        add(positions[offset + i], box.top)
      }
      offset += value.length
    }
    if (!positions.length) add(pos + 1, el.getBoundingClientRect().top)
    return false
  })
  return {lines, insidePaper}
}

function layout() {
  frame = 0
  if (editor.view.composing) return
  const {doc, selection} = editor.state
  const before = extractFlowText(doc)
  const scale = Math.min(1, document.documentElement.clientWidth / sheetWidth)
  paper.style.transform = `scale(${scale})`
  mirror.replaceChildren(DOMSerializer.fromSchema(editor.schema).serializeFragment(doc.content))
  const {lines} = readLines(mirror, 1)
  const widgets: Decoration[] = []
  let page = 0
  let row = 0
  let shift = 0
  const offsets = lines.map((line, i) => {
    if (i && (line.section !== lines[i - 1].section || row === rows)) {
      const gap = sheetHeight - row * interval
      // A block-level widget starts the next visual line without adding
      // document characters. At a block boundary it belongs outside the block.
      widgets.push(Decoration.widget(line.blockStart ? line.pos - 1 : line.pos, () => {
        const seam = document.createElement('span')
        seam.className = 'proof-gap'
        seam.style.height = gap + 'px'
        return seam
      }, {side: -1, key: 'gap-' + gap}))
      shift += gap
      page++
      row = 0
    }
    row++
    return shift
  })
  paper.style.minHeight = (page + 1) * sheetHeight + 'px'
  paper.parentElement!.style.height = (page + 1) * sheetHeight * scale + 'px'
  editor.view.dispatch(editor.state.tr.setMeta(key, DecorationSet.create(doc, widgets)).setMeta('addToHistory', false))
  const {lines: visible, insidePaper} = readLines(editor.view.dom, scale)
  const actualText = editor.view.dom.textContent
  const expectedText = mirror.textContent
  const matches = lines.length === visible.length && lines.every((line, i) =>
    line.pos === visible[i].pos && Math.abs(line.row + offsets[i] - visible[i].row) < 2)
  if (!insidePaper || !matches || before !== extractFlowText(editor.state.doc) || actualText !== expectedText ||
      !selection.eq(editor.state.selection)) {
    stopped = true
    status.textContent = 'Proof paused: rendered lines, selection or text differ from measurement.'
    editor.setEditable(false, false)
    return
  }
  paper.dataset.sheets = String(page + 1)
  paper.dataset.passes = String(Number(paper.dataset.passes ?? 0) + 1)
  if (editor.isFocused && selection.empty) {
    const rect = editor.view.coordsAtPos(selection.head)
    const viewport = window.visualViewport
    const top = viewport?.offsetTop ?? 0
    const bottom = top + (viewport?.height ?? innerHeight)
    if (rect.bottom > bottom - 12) window.scrollBy(0, rect.bottom - bottom + 12)
    else if (rect.top < top + 12) window.scrollBy(0, rect.top - top - 12)
  }
}

Promise.all([document.fonts.load('36px Lora'), document.fonts.load('36px "JetBrains Mono"')]).then(() => {
  // The bottom of an empty inline-block sits on the font baseline.
  function baseline(font: string) {
    const sample = document.createElement('p')
    sample.style.fontFamily = font
    sample.append('Ágj', document.createElement('span'))
    const marker = sample.lastElementChild as HTMLElement
    marker.style.display = 'inline-block'
    mirror.replaceChildren(sample)
    return marker.getBoundingClientRect().top - sample.getBoundingClientRect().top
  }
  const serif = baseline('Lora')
  const mono = baseline('"JetBrains Mono"')
  document.body.style.setProperty('--proof-code-offset', (serif - mono) + 'px')
  const rules = Array.from({length: rows}, (_, i) => {
    const y = interval + serif + i * interval
    return `transparent ${y}px, #00000026 ${y}px ${y + 1}px, transparent ${y + 1}px`
  })
  paper.style.setProperty('--proof-rules', `linear-gradient(to bottom, ${rules.join(',')})`)
  ready = true
  schedule()
})
