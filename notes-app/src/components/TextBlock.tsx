import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TextStyle, FontFamily } from '@tiptap/extension-text-style'
import type { RichNode, TextBlock as Text } from '../types/pages'

const extensions = [StarterKit.configure({link: false}), TextStyle, FontFamily, TaskList, TaskItem]

export function TextBlock({ block, change, focus, autofocus }: {
  block: Text; change: (content: RichNode) => void; focus: (editor: Editor) => void; autofocus: boolean
}) {
  const editor = useEditor({ extensions, content: block.content, autofocus: autofocus ? 'end' : false,
    editorProps: { attributes: { 'aria-label': block.title ? 'Note title' : 'Text block', role: 'textbox' } },
    onFocus: ({editor}) => focus(editor), onUpdate: ({editor}) => change(editor.getJSON()) })
  return <EditorContent editor={editor} className="rich-block" />
}

export function FormatBar({ editor }: { editor: Editor }) {
  const chain = () => editor.chain().focus()
  return <div className="format-bar" aria-label="Text formatting" onPointerDown={e => {
    if (e.target instanceof HTMLButtonElement) e.preventDefault()
  }}>
    <button onClick={() => chain().toggleHeading({level:1}).run()}>Heading</button>
    <button onClick={() => chain().toggleHeading({level:2}).run()}>Subtitle</button>
    <button aria-label="Bold" onClick={() => chain().toggleBold().run()}><b>B</b></button>
    <button aria-label="Italic" onClick={() => chain().toggleItalic().run()}><i>I</i></button>
    <button aria-label="Underline" onClick={() => chain().toggleUnderline().run()}><u>U</u></button>
    <button onClick={() => chain().toggleBulletList().run()}>Bullets</button>
    <button onClick={() => chain().toggleTaskList().run()}>Checklist</button>
    <select aria-label="Selection font" value="" onChange={e => {
      if (e.target.value === 'default') chain().unsetFontFamily().run()
      else chain().setFontFamily(e.target.value).run()
    }}>
      <option value="" disabled>Font</option><option value="default">Book default</option>
      {['Lora','Assistant','JetBrains Mono'].map(f => <option key={f}>{f}</option>)}
    </select>
  </div>
}
