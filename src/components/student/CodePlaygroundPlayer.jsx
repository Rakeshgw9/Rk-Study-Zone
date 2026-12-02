import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LuCheck, LuEye, LuEyeOff, LuLightbulb, LuNotebookPen, LuPlay, LuRotateCcw, LuUpload } from 'react-icons/lu'
import { Tabs } from '../ui/Controls'
import PlaygroundConsole from '../ui/PlaygroundConsole'
import { RichHtml } from '../ui/RichText'
import SandboxFrame from '../ui/SandboxFrame'
import { useTheme } from '../../context/ThemeContext'
import { codeCards, escapeText } from '../../lib/richText'
import { normalizePlayground, playgroundFrameProps, presetInfo, pushConsole } from '../../lib/playground'
import { MAX_PG_FIELD, MAX_PG_NOTES, canSync, clearSaved, hasSolution, isModified, loadSaved, mergeCode, normalizeSaved, pgStorageKey, pickNewer, starterCode, writeSaved } from '../../lib/playgroundStore'

const CodeEditor = lazy(() => import('../ui/CodeEditor'))
const FILES = { html: 'index.html', css: 'style.css', js: 'script.js', jsx: 'App.jsx' }
const LOCAL_DELAY = 400 // ms after the last keystroke → localStorage
const SYNC_DELAY = 2500 // ms after the last keystroke → studentData (optional cloud copy)

const storage = () => { try { return window.localStorage } catch { return null } }
const Fallback = () => <div className="cpp-editor-fallback" role="status">Loading editor…</div>

/**
 * Student view of a Code Playground block (shown inside LessonPage).
 *  - Run re-runs the learner's CURRENT code in the sandbox; typing never re-runs it by itself.
 *  - Reset restores the teacher's starter code (the learner's personal notes are kept).
 *  - Show Solution reveals the teacher's solution (only offered when the teacher wrote one).
 *  - The learner's code + notes are saved on this device (localStorage) and — when `onSync` is given — also in their studentData document,
 *    so they come back after a refresh, and on another device.
 * props: block · uid · portalId · remote (saved copy from studentData, or null) · onSync(blockId, saved|null) · onRun() (optional hook, e.g. mark progress)
 *        preview — teacher's draft preview: nothing is read from or written to storage, so the teacher always sees the current starter code
 */
export default function CodePlaygroundPlayer({ block, uid, portalId, remote = null, onSync, onRun, preview = false }) {
  const d = useMemo(() => normalizePlayground(block.data), [block.data])
  const info = presetInfo(d.preset)
  const consoleOnly = d.preset === 'console'
  const key = pgStorageKey(uid, portalId, block.id)
  const { theme } = useTheme()

  /* ---- initial state: the newer of (this device, cloud) on top of the teacher's starter ---- */
  const initial = useMemo(() => {
    const ls = preview ? null : storage()
    const local = ls ? loadSaved(ls, key) : null
    const best = preview ? null : pickNewer(local, normalizeSaved(remote))
    return { code: mergeCode(d, best), notes: best?.notes || '', at: best?.updatedAt || 0 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, block.id])
  const [code, setCode] = useState(initial.code)
  const [notes, setNotes] = useState(initial.notes)
  const [ran, setRan] = useState(initial.code) // the code the preview is running (changes only on Run / Reset)
  const [runId, setRunId] = useState(1)
  const [logs, setLogs] = useState([])
  const [tab, setTab] = useState(info.tabs[info.tabs.length - 1])
  const [showSol, setShowSol] = useState(false)
  const [askReset, setAskReset] = useState(false)
  const [askLoad, setAskLoad] = useState(false)
  const [status, setStatus] = useState(initial.at ? 'saved' : 'idle') // idle | saving | saved | local
  const [notesOpen, setNotesOpen] = useState(!!initial.notes)

  /* ---- persistence ---- */
  const live = useRef({ code, notes })
  live.current = { code, notes }
  const dirty = useRef(false)
  const localTimer = useRef(null)
  const syncTimer = useRef(null)
  const syncFn = useRef(onSync); syncFn.current = onSync

  const buildSaved = useCallback(() => {
    const { code: c, notes: n } = live.current
    return normalizeSaved({ code: c, notes: n, updatedAt: Date.now() })
  }, [])
  const flushLocal = useCallback(() => {
    const ls = storage(); if (!ls) { setStatus('local'); return null }
    const saved = buildSaved()
    if (!saved) { clearSaved(ls, key); setStatus('idle'); return null }
    setStatus(writeSaved(ls, key, saved) ? 'saved' : 'local')
    return saved
  }, [buildSaved, key])
  const flushSync = useCallback((saved) => {
    if (!syncFn.current) return
    // a copy that is too large stays on this device only; a block with no work left removes its cloud copy
    if (!saved) syncFn.current(block.id, null)
    else if (canSync(saved)) syncFn.current(block.id, saved)
  }, [block.id])

  const touch = useCallback(() => {
    if (preview) return
    dirty.current = true
    setStatus('saving')
    clearTimeout(localTimer.current); clearTimeout(syncTimer.current)
    localTimer.current = setTimeout(flushLocal, LOCAL_DELAY)
    syncTimer.current = setTimeout(() => { const s = flushLocal(); dirty.current = false; flushSync(s) }, SYNC_DELAY)
  }, [preview, flushLocal, flushSync])

  // leaving the lesson (or closing the tab) must not lose the last edits
  useEffect(() => {
    const flush = () => { if (!dirty.current) return; clearTimeout(localTimer.current); clearTimeout(syncTimer.current); const s = flushLocal(); dirty.current = false; flushSync(s) }
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
  }, [flushLocal, flushSync])

  /* ---- actions ---- */
  const run = useCallback(() => {
    setRan({ ...live.current.code })
    setRunId((n) => n + 1)
    setLogs([])
    onRun?.()
  }, [onRun])
  const onConsole = useCallback((e) => setLogs((l) => pushConsole(l, e)), [])
  const onError = useCallback((m) => setLogs((l) => pushConsole(l, { level: 'error', text: m })), [])

  const edit = (field, v) => { setCode((c) => ({ ...c, [field]: v.slice(0, MAX_PG_FIELD) })); touch() }
  const editNotes = (v) => { setNotes(v.slice(0, MAX_PG_NOTES)); touch() }

  const reset = () => {
    const st = starterCode(d)
    live.current = { ...live.current, code: st }
    setCode(st); setRan(st); setRunId((n) => n + 1); setLogs([]); setAskReset(false)
    touch()
  }
  const loadSolution = () => {
    const next = { ...live.current.code, js: d.solutionJs }
    live.current = { ...live.current, code: next }
    setCode(next); setRan(next); setRunId((n) => n + 1); setLogs([]); setAskLoad(false); setTab(info.tabs[info.tabs.length - 1])
    touch()
  }

  const tabs = info.tabs.map((t) => ({ value: t, label: t === 'js' ? info.jsLabel : t.toUpperCase() }))
  const activeTab = info.tabs.includes(tab) ? tab : info.tabs[info.tabs.length - 1]
  const codeLang = activeTab === 'js' ? (d.preset === 'react' ? 'jsx' : 'js') : activeTab
  const fileName = FILES[activeTab === 'js' && d.preset === 'react' ? 'jsx' : activeTab]
  const frame = useMemo(() => playgroundFrameProps(d, ran), [d, ran])
  const modified = isModified(d, code)
  const solutionHtml = useMemo(() => (hasSolution(d)
    ? codeCards(`<pre class="language-${d.preset === 'react' ? 'jsx' : 'js'}"><code>${escapeText(d.solutionJs)}</code></pre>`)
    : ''), [d])
  const statusText = preview ? 'Preview — changes are not saved' : { idle: 'Your work saves automatically', saving: 'Saving…', saved: 'Saved on this device', local: 'Could not save (storage is full or blocked)' }[status]

  return (
    <div className="cpp" data-preset={d.preset}>
      <header className="cpp-head">
        <h3 className="cpp-title">{d.title || 'Code Playground'}</h3>
        <span className="cpp-chip">{info.label}</span>
        <span className={`cpp-status ${status}`} role="status" aria-live="polite">{status === 'saved' && <LuCheck aria-hidden="true" />} {statusText}</span>
      </header>

      {d.notes && <RichHtml className="cpp-notes" value={d.notes} />}

      <section className="cpp-card" aria-label="Your code">
        <div className="cpp-bar">
          <Tabs value={activeTab} onChange={setTab} items={tabs} size="sm" />
          <div className="cpp-actions">
            <button type="button" className="btn ui-btn ui-btn-primary btn-sm cpp-run" onClick={run}><LuPlay aria-hidden="true" /> Run</button>
            {!askReset
              ? <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setAskReset(true)} disabled={!modified} title="Go back to the starter code"><LuRotateCcw aria-hidden="true" /> Reset</button>
              : (
                <span className="cpp-confirm" role="alertdialog" aria-label="Confirm reset">
                  Replace your code with the starter?
                  <button type="button" className="btn ui-btn ui-btn-danger btn-sm" onClick={reset}>Yes, reset</button>
                  <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setAskReset(false)}>Cancel</button>
                </span>
              )}
            {hasSolution(d) && (
              <button type="button" className={`btn ui-btn btn-sm ${showSol ? 'ui-btn-secondary' : 'cpp-solution-btn'}`} onClick={() => setShowSol((v) => !v)} aria-expanded={showSol}>
                {showSol ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />} {showSol ? 'Hide Solution' : 'Show Solution'}
              </button>
            )}
          </div>
        </div>
        <div className="cpp-file"><kbd>{fileName}</kbd></div>
        <Suspense fallback={<Fallback />}>
          <CodeEditor
            key={`${block.id}-${d.preset}-${activeTab}`}
            lang={codeLang}
            value={code[activeTab] || ''}
            onChange={(v) => edit(activeTab, v)}
            height="260px"
            dark={theme !== 'light'}
            ariaLabel={`${fileName} — your code`}
            getHtml={() => code.html}
            getCss={() => code.css}
          />
        </Suspense>
        <p className="cpp-hint"><LuLightbulb aria-hidden="true" /> Change the code, then press <b>Run</b> to see the result.</p>
      </section>

      {showSol && solutionHtml && (
        <section className="cpp-card cpp-solution" aria-label="Teacher's solution">
          <div className="cpp-bar">
            <strong>Solution</strong>
            {!askLoad
              ? <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setAskLoad(true)}><LuUpload aria-hidden="true" /> Use in my editor</button>
              : (
                <span className="cpp-confirm" role="alertdialog" aria-label="Confirm loading the solution">
                  Replace your {info.jsLabel} code with the solution?
                  <button type="button" className="btn ui-btn ui-btn-primary btn-sm" onClick={loadSolution}>Yes, replace</button>
                  <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setAskLoad(false)}>Cancel</button>
                </span>
              )}
          </div>
          <div className="cpp-solution-code" dangerouslySetInnerHTML={{ __html: solutionHtml }} />
        </section>
      )}

      <section className="cpp-card cpp-output" aria-label="Output">
        <div className="cpp-bar"><strong>{consoleOnly ? 'Console output' : 'Output'}</strong></div>
        <div className={consoleOnly ? 'pg-hidden-frame' : 'cpp-frame'}>
          <SandboxFrame key={runId} {...frame} title={`${d.title || 'Playground'} output`} minHeight={consoleOnly ? 1 : 140} onConsole={onConsole} onError={onError} />
        </div>
        {(d.showConsole || consoleOnly) && <PlaygroundConsole entries={logs} onClear={() => setLogs([])} />}
      </section>

      <section className="cpp-card cpp-mynotes">
        <button type="button" className="cpp-notes-toggle" onClick={() => setNotesOpen((o) => !o)} aria-expanded={notesOpen}>
          <LuNotebookPen aria-hidden="true" /> My notes <small>{notes.trim() ? `${notes.trim().length} characters` : 'private to you'}</small> <span aria-hidden="true">{notesOpen ? '▾' : '▸'}</span>
        </button>
        {notesOpen && (
          <div className="cpp-notes-body">
            <textarea className="ui-input cpp-textarea" rows={4} value={notes} maxLength={MAX_PG_NOTES} onChange={(e) => editNotes(e.target.value)} placeholder="Write what you learned, or questions to ask your teacher…" aria-label="My notes for this exercise" />
          </div>
        )}
      </section>
    </div>
  )
}
