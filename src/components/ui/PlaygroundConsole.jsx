import { useEffect, useRef, useState } from 'react'

/** Collapsible console for the Code Playground (builder preview + student player).
 *  entries: [{ id, level, text }] (see lib/playground.pushConsole). Uses the same .code-console / .cl styles as the HTML block console. */
export default function PlaygroundConsole({ entries = [], onClear, defaultOpen = true, label = 'Console' }) {
  const [open, setOpen] = useState(defaultOpen)
  const bodyRef = useRef(null)
  const errors = entries.filter((e) => e.level === 'error').length
  const warns = entries.filter((e) => e.level === 'warn').length
  useEffect(() => { const el = bodyRef.current; if (el && open) el.scrollTop = el.scrollHeight }, [entries.length, open])
  return (
    <div className="code-console pg-console">
      <button type="button" className="code-console-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {label} ({entries.length}) <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        {errors > 0 && <span className="pg-con-badge err">{errors} error{errors === 1 ? '' : 's'}</span>}
        {warns > 0 && <span className="pg-con-badge warn">{warns} warning{warns === 1 ? '' : 's'}</span>}
        {onClear && (
          <span className="ms-auto" role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onClear() }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onClear() } }}>Clear</span>
        )}
      </button>
      {open && (
        <div className="code-console-body" ref={bodyRef} role="log" aria-live="polite">
          {entries.length === 0
            ? <small className="text-soft">console.log() output and errors appear here.</small>
            : entries.map((l) => <div key={l.id} className={`cl cl-${l.level}`}>{l.level === 'error' ? '✖' : l.level === 'warn' ? '⚠' : '›'} {l.text}</div>)}
        </div>
      )}
    </div>
  )
}
