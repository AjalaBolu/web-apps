import { useRef, type ReactNode } from 'react'

export default function Settings({ label, children, search = false, symbol }: {
  label: string; children: ReactNode; search?: boolean; symbol?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button className="icon-button" type="button" aria-label={label} title={label}
      onClick={() => dialog.current?.showModal()}>
      {search ? <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg>
        : <span aria-hidden="true">{symbol ?? '⚙︎'}</span>}
    </button>
    <dialog ref={dialog} aria-label={label} className="panel">
      <header><h2>{label}</h2><button type="button" aria-label={'Close ' + label} onClick={() => dialog.current?.close()}>×</button></header>
      <div className="stack">{children}</div>
    </dialog>
  </>
}
