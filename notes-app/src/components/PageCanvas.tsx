import { useRef, useState, type PointerEvent } from 'react'
import type { Editor } from '@tiptap/react'
import type { Block, Bounds, Page } from '../types/pages'
import { clamp, fit, height, pagePoint, textBlock, width } from '../lib/canvas'
import { FormatBar, TextBlock } from './TextBlock'
import type { NoteImage } from '../api/images'
import ImagePreview from './ImagePreview'
import CodeBlock from './CodeBlock'
import Settings from './Settings'

export default function PageCanvas({ page, edit, images, upload, removeImage, activate }: {
  activate: () => void
  images: NoteImage[]
  upload: (files: File[], point: {x:number; y:number}, select: (id: string) => void) => void
  removeImage: (id: string, done: () => void) => void
  page: Page; edit: (change: (page: Page) => Page) => void
}) {
  const sheet = useRef<HTMLDivElement>(null)
  const cursor = useRef({x:55,y:180})
  const camera = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  function picked(input: HTMLInputElement) {
    upload(Array.from(input.files ?? []), cursor.current, select)
    input.value = ''
  }
  const drag = useRef<{ pointer: number; id: string; start: Bounds; x: number; y: number; resize: boolean } | null>(null)
  const [selected, select] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [fresh, setFresh] = useState('')
  function blocks(change: (blocks: Block[]) => Block[]) {
    edit(p => ({...p, doc: {...p.doc, blocks: change(p.doc.blocks)}}))
  }
  function patch(id: string, change: (block: Block) => Block) {
    blocks(items => items.map(item => item.id === id ? change(item) : item))
  }
  function begin(e: PointerEvent<HTMLButtonElement>, block: Block, resize: boolean) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = pagePoint(e.clientX,e.clientY,sheet.current!.getBoundingClientRect())
    drag.current = {pointer:e.pointerId, id:block.id, start:block, ...point, resize}
  }
  function move(e: PointerEvent) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    const p = pagePoint(e.clientX,e.clientY,sheet.current!.getBoundingClientRect())
    const dx = p.x-d.x, dy = p.y-d.y, b = d.start
    const bounds = d.resize ? {x:b.x,y:b.y,w:clamp(b.w+dx,80,width-b.x),h:clamp(b.h+dy,54,height-b.y)}
      : fit({...b,x:b.x+dx,y:b.y+dy})
    patch(d.id, block => ({...block, ...bounds}))
  }
  const active = page.doc.blocks.find(b => b.id === selected)
  return <section className="canvas-page" id={'page-'+page.id} onFocusCapture={activate} onPointerDownCapture={activate}>
    <div className="block-tools">
      <Settings label="Insert block" symbol="+">
        <button onClick={e => { e.currentTarget.closest('dialog')?.close(); camera.current?.click() }}>Take photo</button>
        <button onClick={e => { e.currentTarget.closest('dialog')?.close(); picker.current?.click() }}>Choose photos</button>
        <button onClick={e => {
          e.currentTarget.closest('dialog')?.close()
          const block: Block = {type:'code',id:crypto.randomUUID(),code:'',...fit({...cursor.current,w:440,h:190})}
          blocks(items => [...items,block]); select(block.id)
        }}>Code block</button>
      </Settings>
      <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e => picked(e.target)} />
      <input hidden ref={picker} type="file" accept="image/*" multiple onChange={e => picked(e.target)} />
      {active && <>
      {active.type === 'text' && editor && !editor.isDestroyed && <FormatBar editor={editor} />}
      <Settings label="Block settings" symbol="⋯"><button onClick={() => {
        const done = () => {
          blocks(items => items.filter(b => b.id !== selected)); select(''); setEditor(null)
        }
        if (active.type === 'image') removeImage(active.imageId, done)
        else done()
      }}>Delete block</button></Settings>
      </>}
    </div>
    <div className={'canvas-paper ' + page.paper} ref={sheet} tabIndex={0} aria-label="Page canvas"
      onPointerDownCapture={e => { cursor.current = pagePoint(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect()) }}
      onPasteCapture={e => {
        const files = Array.from(e.clipboardData.files).filter(f => f.type.startsWith('image/'))
        if (files.length) { e.preventDefault(); e.stopPropagation(); upload(files,cursor.current,select) }
      }}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
      onDropCapture={e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault(); e.stopPropagation()
        upload(Array.from(e.dataTransfer.files),pagePoint(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect()),select)
      }}
      onPointerMove={move} onLostPointerCapture={() => { drag.current = null }}
      onClick={e => {
        if (e.target !== sheet.current) return
        const point = pagePoint(e.clientX,e.clientY,sheet.current!.getBoundingClientRect())
        const block = textBlock('', {...point,w:350,h:138})
        setFresh(block.id); select(block.id); blocks(items => [...items,block])
      }}>
      {page.doc.blocks.map(block => <div key={block.id} className={'canvas-block' + (selected === block.id ? ' selected' : '')}
        onPointerDown={() => select(block.id)}
        style={{left:block.x/width*100+'%',top:block.y/height*100+'%',width:block.w/width*100+'%',height:block.h/height*100+'%'}}>
        {block.type === 'image' && (() => {
          const image = images.find(i => i.id === block.imageId)
          return image ? <ImagePreview image={image} number={images.indexOf(image)+1} /> : <p>Photo unavailable</p>
        })()}
        {block.type === 'code' && <CodeBlock code={block.code}
          change={code => patch(block.id,b => b.type === 'code' ? {...b,code} : b)} />}
        {block.type === 'text' && <TextBlock block={block} autofocus={fresh === block.id}
          focus={e => { select(block.id); setEditor(e) }}
          change={content => patch(block.id,b => b.type === 'text' ? {...b,content} : b)} />}
        {selected === block.id && <>
          <button className="handle move" aria-label="Move block" onPointerDown={e => begin(e,block,false)}>✥</button>
          <button className="handle resize" aria-label="Resize block" onPointerDown={e => begin(e,block,true)}>↘</button>
        </>}
      </div>)}
    </div>
  </section>
}
