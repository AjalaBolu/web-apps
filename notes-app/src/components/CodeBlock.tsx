import { useRef, useState } from 'react'
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('python', python)
hljs.registerLanguage('sql', sql)

export default function CodeBlock({ code, change }: { code: string; change: (value: string) => void }) {
  const [editing, setEditing] = useState(!code)
  const input = useRef<HTMLTextAreaElement>(null)
  const [copy, setCopy] = useState('Copy')
  return <div className="code-block">
    <button className="copy-code" onClick={async () => {
      try { await navigator.clipboard.writeText(code); setCopy('Copied') }
      catch { setCopy('Copy failed') }
    }}>{copy}</button>
    {editing ? <textarea ref={input} aria-label="Code" spellCheck={false} value={code}
      onBlur={() => setEditing(false)} onChange={e => { setCopy('Copy'); change(e.target.value) }} />
      : <button className="code-preview" aria-label="Edit code" onClick={() => { setEditing(true); requestAnimationFrame(() => input.current?.focus()) }}>
        <code dangerouslySetInnerHTML={{__html: hljs.highlightAuto(code).value || 'Enter code…'}} />
      </button>}
  </div>
}
