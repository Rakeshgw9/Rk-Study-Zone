import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { LuPlay, LuRotateCcw, LuSave } from 'react-icons/lu'
import { Field, Section, Tabs, Toggle } from '../ui/Controls'
import PackageManager from '../ui/PackageManager'
import PlaygroundConsole from '../ui/PlaygroundConsole'
import { RichField, RichHtml } from '../ui/RichText'
import SandboxFrame from '../ui/SandboxFrame'
import { EditorFallback } from './HtmlBlockEditor'
import { PLAYGROUND_PRESETS, PRESET_SAMPLES, codeSignature, normalizePlayground, playgroundFrameProps, presetInfo, pushConsole } from '../../lib/playground'

const CodeEditor = lazy(() => import('../ui/CodeEditor'))
const FILES = { html: 'index.html', css: 'style.css', js: 'script.js', jsx: 'App.jsx', solution: 'solution' }

/** Is the code still exactly the starter sample of `preset`? (then switching preset may safely swap in the new sample) */
const isUntouched = (d, preset) => ['html', 'css', 'js'].every((k) => (d[k] || '') === PRESET_SAMPLES[preset][k])

/** Centre pane of the builder: exercise title, preset, concept notes, starter-code tabs (+ solution), live preview and console. */
export function PlaygroundCenter({ block, setData, ui, setUi }) {
  const d = useMemo(() => normalizePlayground(block.data), [block.data])
  const info = presetInfo(d.preset)
  const tabs = [...info.tabs.map((t) => ({ value: t, label: t === 'js' ? info.jsLabel : t.toUpperCase() })), { value: 'solution', label: 'Solution' }]
  const tab = tabs.some((t) => t.value === ui.pgTab) ? ui.pgTab : info.tabs[info.tabs.length - 1] // default: the JS / JSX tab
  const [logs, setLogs] = useState([])
  const [run, setRun] = useState(0)

  const sig = codeSignature(d)
  useEffect(() => { setLogs([]) }, [sig, run]) // fresh console for every (re)run
  const onConsole = useCallback((e) => setLogs((l) => pushConsole(l, e)), [])
  const onError = useCallback((m) => setLogs((l) => pushConsole(l, { level: 'error', text: m })), [])

  const changePreset = (preset) => {
    if (preset === d.preset) return
    const patch = { preset }
    if (isUntouched(d, d.preset)) Object.assign(patch, PRESET_SAMPLES[preset]) // only replace code the teacher has not changed
    setData(patch)
    setUi({ pgTab: undefined })
  }

  const field = tab === 'solution' ? 'solutionJs' : tab
  const codeLang = tab === 'solution' || tab === 'js' ? (d.preset === 'react' ? 'jsx' : 'js') : tab
  const frame = playgroundFrameProps(d)
  const consoleOnly = d.preset === 'console'

  return (
    <div className="editor-stack playground-editor">
      <div className="ed-card">
        <div className="ed-card-head flex-wrap gap-2"><strong>Exercise</strong></div>
        <div className="pg-fields">
          <Field label="Exercise title">
            <input className="ui-input" value={d.title} maxLength={120} onChange={(e) => setData({ title: e.target.value })} placeholder="e.g. Build a click counter" />
          </Field>
          <Field label="Language preset">
            <select className="ui-input ui-select" value={d.preset} onChange={(e) => changePreset(e.target.value)} aria-label="Language preset">
              {PLAYGROUND_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </Field>
        </div>
        <div className="pg-notes">
          <RichField label="Concept notes / task instructions" value={d.notes} onChange={(v) => setData({ notes: v })} rows={5} placeholder="Explain the concept and tell students what to try…" />
        </div>
      </div>

      <div className="ed-card">
        <div className="ed-card-head flex-wrap gap-2">
          <strong>Starter code</strong>
          <Tabs value={tab} onChange={(v) => setUi({ pgTab: v })} items={tabs} size="sm" />
        </div>
        <div className="code-file"><kbd>{FILES[tab === 'js' && d.preset === 'react' ? 'jsx' : tab]}</kbd>{tab === 'solution' && <small className="text-soft ms-2">Optional — students see it only when they press “Show Solution”.</small>}</div>
        <Suspense fallback={<EditorFallback />}>
          <CodeEditor
            key={`${d.preset}-${tab}`}
            lang={codeLang}
            value={d[field]}
            onChange={(v) => setData({ [field]: v })}
            height="280px"
            ariaLabel={`${tab} code`}
            getHtml={() => d.html}
            getCss={() => d.css}
          />
        </Suspense>
      </div>

      <div className="ed-card pg-preview">
        <div className="ed-card-head flex-wrap gap-2">
          <strong>Live preview{consoleOnly ? ' (console)' : ''}</strong>
          <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setRun((n) => n + 1)}><LuRotateCcw /> Re-run</button>
        </div>
        <div className={consoleOnly ? 'pg-hidden-frame' : 'pg-frame'}>
          <SandboxFrame key={run} {...frame} title={`${d.title || 'Playground'} preview`} minHeight={consoleOnly ? 1 : 140} onConsole={onConsole} onError={onError} />
        </div>
        {(d.showConsole || consoleOnly) && <PlaygroundConsole entries={logs} onClear={() => setLogs([])} />}
        {!d.js.trim() && <p className="pg-hint"><LuPlay /> Add some {info.jsLabel} code to see it run here.</p>}
      </div>
    </div>
  )
}

/** Right-hand properties panel: console toggle, CDN packages (React / ReactDOM / Babel / Bootstrap …), save. */
export function PlaygroundProps({ block, setData, onSave, dirty }) {
  const d = normalizePlayground(block.data)
  return (
    <div className="props playground-props">
      <Section title="Student view">
        <Toggle id="pg-console" checked={d.showConsole} onChange={(v) => setData({ showConsole: v })} label="Show console panel" />
        <p className="ui-hint mt-2">Captures console.log / warn / error. The JavaScript Console preset always shows it.</p>
      </Section>
      <Section title="Packages (CDN)">
        {d.preset === 'react' && <p className="ui-hint mb-2">React 18, ReactDOM and Babel load automatically for the React JSX preset — add extras such as Bootstrap below.</p>}
        <PackageManager value={d.packages} onChange={(packages) => setData({ packages })} />
      </Section>
      <button className="btn ui-btn ui-btn-primary w-100 mt-3" onClick={onSave}><LuSave /> {dirty ? 'Save Block' : 'Saved'}</button>
    </div>
  )
}

/** Read-only card for the chapter canvas (when the block is not being edited): title, notes and the live output
 *  (for the JavaScript Console preset, which has no visual output, the code itself). */
export function PlaygroundSummary({ block }) {
  const d = normalizePlayground(block.data)
  const frame = playgroundFrameProps(d)
  return (
    <div className="pg-summary">
      <div className="pg-summary-head"><strong>{d.title || 'Code Playground'}</strong><span className="pg-chip">{presetInfo(d.preset).label}</span></div>
      {d.notes && <RichHtml className="pg-summary-notes" value={d.notes} />}
      {d.preset === 'console'
        ? <pre className="pg-summary-code"><code>{d.js}</code></pre>
        : <SandboxFrame {...frame} title={`${d.title || 'Playground'} preview`} minHeight={120} />}
    </div>
  )
}
