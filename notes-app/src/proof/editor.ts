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
mirror.inert = true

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
// Keep both layouts under the same transformed paper, with the same editor
// classes and subpixel origin. The mirror contains only serialized model DOM.
mirror.className = editor.view.dom.className + ' proof-measure'
editor.view.dom.parentElement!.append(mirror)
editor.view.dom.addEventListener('compositionend', schedule)
window.addEventListener('resize', schedule)
window.visualViewport?.addEventListener('resize', schedule)

const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'})
const words = new Intl.Segmenter(undefined, {granularity: 'word'})
const rows = 19
const interval = 52
type Line = { pos: number, row: number, section: number, blockStart: boolean }

// Read actual grapheme boxes. The mirror has the same block structure and
// type metrics, but contains neither editing widgets nor an editor instance.
function readLines(surface: HTMLElement, scale: number) {
  const blocks = [...surface.querySelectorAll<HTMLElement>('p, pre, h1, h2, h3, h4, h5, h6')]
  const lines: Line[] = []
  const glyphs: {pos: number, y: number, line: number}[] = []
  let section = 0
  let index = 0
  const bounds = surface.getBoundingClientRect()
  const top = bounds.top
  let overflow: Record<string, number> | undefined
  editor.state.doc.descendants((block, pos) => {
    if (block.type.name === 'horizontalRule') section++
    if (!block.isTextblock) return true
    const el = blocks[index++]
    const positions = textPositions(block, pos)
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let offset = 0
    let center = -Infinity
    const add = (position: number, y: number, height: number) => {
      // Different fonts can have different ink tops on the same 52-unit line.
      // Classify by line center, then verify every glyph top independently.
      const middle = (y + height / 2 - top) / scale
      if (Math.abs(middle - center) > interval / 2) {
        lines.push({pos: position, row: (y - top) / scale, section, blockStart: position === pos + 1})
        center = middle
      }
      glyphs.push({pos: position, y: (y - top) / scale, line: lines.length - 1})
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
          if (!overflow && (box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
              bottom > sheetBottom || bottom > paper.offsetHeight)) overflow = {pos: positions[offset + i], left: box.left, right: box.right, minLeft: bounds.left, maxRight: bounds.right, bottom, sheetBottom, paperBottom: paper.offsetHeight}
        }
        // A range at a soft wrap can also have a zero-width caret fragment.
        // Use the glyph for line detection and keep the full bounds check above.
        const glyph = Array.from(range.getClientRects()).find(rect => rect.width > 0)
        const position = surface === editor.view.dom ? editor.view.posAtDOM(node, i) : positions[offset + i]
        add(position, glyph?.top ?? box.top, glyph?.height ?? box.height)
      }
      offset += value.length
    }
    if (!positions.length) add(pos + 1, el.getBoundingClientRect().top, interval * scale)
    return false
  })
  return {lines, glyphs, overflow}
}

const proofFonts = ['36px Lora', '36px "JetBrains Mono"']
// A boundary within a word is valid only for an overlong token. Resolve the
// proposed model position in the real, undecorated editor before adding a gap.
function splitWord(pos: number) {
  const resolved = editor.state.doc.resolve(pos)
  const block = resolved.parent
  const text = block.textBetween(0, block.content.size, '', '\n')
  const word = words.segment(text).containing(resolved.parentOffset)
  // CJK dictionaries group characters into words that may legally wrap.
  if (!word || word.index === resolved.parentOffset ||
      !/^[\p{Script=Latin}\p{Mark}\p{Number}]+$/u.test(word.segment)) return
  const view = editor.view
  const start = resolved.start() + word.index
  const from = view.domAtPos(start, 1)
  const to = view.domAtPos(start + word.segment.length, -1)
  const range = document.createRange()
  range.setStart(from.node, from.offset)
  range.setEnd(to.node, to.offset)
  const wordWidth = Array.from(range.getClientRects()).reduce((sum, rect) => sum + rect.width, 0)
  const element = view.nodeDOM(resolved.before())
  if (!(element instanceof HTMLElement)) return
  const available = element.getBoundingClientRect().width
  if (wordWidth <= available) return {pos, wordStart: start, wordWidth, available}
}

function metrics(el: HTMLElement) {
  const css = getComputedStyle(el)
  return {width: css.width, screenWidth: el.getBoundingClientRect().width,
    fontFamily: css.fontFamily, fontSize: css.fontSize, letterSpacing: css.letterSpacing,
    whiteSpace: css.whiteSpace, wordBreak: css.wordBreak, overflowWrap: css.overflowWrap,
    textRendering: css.textRendering}
}

function pause(failures: string[], details: object) {
  stopped = true
  status.textContent = 'Proof paused · ' + failures.join(', ') + '\n' + JSON.stringify({
    userAgent: navigator.userAgent, devicePixelRatio, ...details,
    fonts: {
      status: document.fonts.status,
      Lora: document.fonts.check('36px Lora'),
      'JetBrains Mono': document.fonts.check('36px "JetBrains Mono"'),
      Assistant: document.fonts.check('16px Assistant'),
    },
  }, null, 2)
  editor.setEditable(false, false)
}

function layout() {
  frame = 0
  if (editor.view.composing) return
  const {doc, selection} = editor.state
  const before = extractFlowText(doc)
  const scale = Math.min(1, document.documentElement.clientWidth / sheetWidth)
  paper.style.transform = `scale(${scale})`
  mirror.style.width = getComputedStyle(editor.view.dom).width
  mirror.replaceChildren(DOMSerializer.fromSchema(editor.schema).serializeFragment(doc.content))
  const measured = readLines(mirror, scale)
  const {lines} = measured

  // Check natural wraps before inserting a widget. A bad candidate must
  // never split a word in the visible editor, even on a failed proof.
  function decorate(set: DecorationSet) {
    editor.view.dispatch(editor.state.tr.setMeta(key, set).setMeta('addToHistory', false))
  }
  if (key.getState(editor.state)?.find().length) decorate(DecorationSet.empty)
  const natural = readLines(editor.view.dom, scale)
  const naturalOffsets = lines.map(() => 0)
  if (!verify(natural, naturalOffsets, 'before placing seams')) return
  const widgets: Decoration[] = []
  let page = 0
  let row = 0
  let shift = 0
  let invalidWord: ReturnType<typeof splitWord>
  const offsets = lines.map((line, i) => {
    if (i && (line.section !== lines[i - 1].section || row === rows)) {
      if (!line.blockStart) invalidWord ??= splitWord(line.pos)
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
  if (invalidWord) {
    verify(natural, naturalOffsets, 'checking word at proposed seam', invalidWord)
    return
  }
  paper.style.minHeight = (page + 1) * sheetHeight + 'px'
  paper.parentElement!.style.height = (page + 1) * sheetHeight * scale + 'px'
  decorate(DecorationSet.create(doc, widgets))
  const rendered = readLines(editor.view.dom, scale)
  if (!verify(rendered, offsets, 'after placing seams')) return

  function verify(rendered: ReturnType<typeof readLines>, offsets: number[], stage: string, word?: ReturnType<typeof splitWord>) {
    const visible = rendered.lines
    const overflow = stage === 'after placing seams' ? rendered.overflow : undefined
    const glyphIndex = measured.glyphs.findIndex((g, i) => {
      const v = rendered.glyphs[i]
      return !v || g.pos !== v.pos || Math.abs(g.y + offsets[g.line] - v.y) >= 2
    })
    const actualText = editor.view.dom.textContent
    const expectedText = mirror.textContent
    const first = lines.findIndex((line, i) => !visible[i] ||
      line.pos !== visible[i].pos || Math.abs(line.row + offsets[i] - visible[i].row) >= 2)
    const after = extractFlowText(editor.state.doc)
    const failures = []
    if (mirror.getBoundingClientRect().width !== editor.view.dom.getBoundingClientRect().width) failures.push('width')
    if (first >= 0 || lines.length !== visible.length) failures.push('lines')
    if (glyphIndex >= 0 || measured.glyphs.length !== rendered.glyphs.length) failures.push('glyphs')
    if (word) failures.push('lines (word split)')
    if (overflow) failures.push('bounds')
    if (before !== after || actualText !== expectedText) failures.push('text')
    if (!selection.eq(editor.state.selection)) failures.push('selection')
    if (failures.length) {
      const i = first >= 0 ? first : Math.min(lines.length, visible.length)
      const report = {
        stage, lines: { measured: lines.length, rendered: visible.length, firstDifference: failures.includes('lines') ? {
          line: i + 1, measuredPosition: lines[i]?.pos, renderedPosition: visible[i]?.pos,
          measuredY: lines[i] && lines[i].row + offsets[i], renderedY: visible[i]?.row,
        } : null },
        glyphs: {measured: measured.glyphs.length, rendered: rendered.glyphs.length,
          firstDifference: glyphIndex < 0 ? null : {index: glyphIndex,
            measuredPosition: measured.glyphs[glyphIndex].pos, renderedPosition: rendered.glyphs[glyphIndex]?.pos,
            measuredY: measured.glyphs[glyphIndex].y + offsets[measured.glyphs[glyphIndex].line],
            renderedY: rendered.glyphs[glyphIndex]?.y}},
        word, bounds: overflow ?? 'within paper',
        selection: {before: selection.toJSON(), after: editor.state.selection.toJSON()},
        text: {before: before.length, after: after.length, measured: expectedText.length, rendered: actualText.length,
          logicalEqual: before === after, renderedEqual: expectedText === actualText},
        layout: {measured: metrics(mirror), rendered: metrics(editor.view.dom), scale},
      }
      decorate(DecorationSet.empty)
      pause(failures, report)
      return false
    }
    return true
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

async function start() {
  const results = await Promise.allSettled(proofFonts.map(font => document.fonts.load(font)))
  await document.fonts.ready
  const faces = results.map((result, i) => ({
    font: proofFonts[i], expectedAtLeast: 1,
    loaded: result.status === 'fulfilled' ? result.value.filter(face => face.status === 'loaded').length : 0,
    error: result.status === 'rejected' ? String(result.reason) : undefined,
  }))
  if (faces.some(face => face.loaded === 0 || !document.fonts.check(face.font))) {
    pause(['fonts'], {stage: 'before first measurement', faces})
    return
  }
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
  document.fonts.addEventListener('loadingdone', schedule)
}
void start()
