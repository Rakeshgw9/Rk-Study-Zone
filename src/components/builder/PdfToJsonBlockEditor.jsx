import { Suspense, lazy, useMemo, useRef, useState } from 'react'
import { LuCirclePlus, LuClipboardCopy, LuFileText, LuFileUp, LuListChecks, LuPlus, LuSave, LuSparkles, LuTrash2, LuWandSparkles, LuX } from 'react-icons/lu'
import { Field, NumberField, Section, Tabs, Toggle } from '../ui/Controls'
import StudioView from '../ui/StudioView'
import ExercisePractice from '../student/ExercisePractice'
import { EditorFallback } from './HtmlBlockEditor'
import { newBlock } from '../../lib/content'
import { studioFromJson } from '../../lib/jsonStudio'
import { validateLessonJson } from '../../lib/jsonLesson'
import { OCR_LANGUAGES, readPdfPages, recognizePages, validateOcrFile } from '../../lib/pageOcr'
import { copyText } from '../../lib/codeCopy'
import { MAX_SOURCE_CHARS, NOTES_MODES, applyAiReply, buildAiPrompt, convertNotes, exercisesOf, exercisesToMcqQuestions, normalizeExercise, normalizeOptions, notesOnly, titleOf, validateExercises, withExercises } from '../../lib/smartNotesConverter'

const CodeEditor = lazy(() => import('../ui/CodeEditor'))
const TABS = [{ value: 'preview', label: 'Preview' }, { value: 'exercises', label: 'Exercises' }, { value: 'json', label: 'JSON' }, { value: 'ai', label: 'AI helper' }]
const LETTERS = 'ABCDEF'

/** Centre pane: source (PDF or pasted text) → options → generated bilingual JSON notes + auto exercises, all editable before inserting. */
export function PdfToJsonCenter({ block, setData, ui, setUi, onInsertBlocks }) {
  const d = block.data || {}
  const opt = normalizeOptions(d.options)
  const json = String(d.json || '')
  const tab = TABS.some((t) => t.value === ui.p2jTab) ? ui.p2jTab : 'preview'
  const [busy, setBusy] = useState('') // '' | 'read'
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState([])
  const [range, setRange] = useState('')
  const [lang, setLang] = useState('eng')
  const [askReplace, setAskReplace] = useState(false)
  const [aiReply, setAiReply] = useState('')
  const [aiMsg, setAiMsg] = useState(null)
  const [copied, setCopied] = useState('')
  const abort = useRef(null)

  const setOpt = (patch) => setData({ options: { ...opt, ...patch } })
  const exercises = useMemo(() => exercisesOf(json), [json])
  const studio = useMemo(() => studioFromJson(json), [json])
  const check = useMemo(() => (json.trim() ? validateLessonJson(json) : null), [json])
  const exErrors = useMemo(() => validateExercises(exercises), [exercises])

  /* ---- source: PDF (text layer first, OCR only for pages without text) or pasted text ---- */
  const readPdf = async (file) => {
    setError('')
    const bad = validateOcrFile(file, { allowPdf: true })
    if (bad) return setError(bad)
    if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) return setError('Please choose a PDF file, or paste your notes into the text box.')
    const ctl = new AbortController(); abort.current = ctl
    setBusy('read'); setProgress('Opening the PDF…')
    try {
      const { pages, total, truncated } = await readPdfPages(file, range, (n, t) => setProgress(`Reading page ${n} of ${t}…`))
      const { results } = await recognizePages(pages.map((p) => ({ id: p.pdfPage, blob: p.blob, textLayer: p.textLayer })), {
        lang, signal: ctl.signal,
        onProgress: (p) => setProgress(`${p.status || 'Reading'} · page ${Math.min(p.index + 1, p.total)} of ${p.total}`),
      })
      const text = results.map((r) => r.text).filter(Boolean).join('\n\n')
      if (!text.trim()) throw new Error('No readable text was found in this PDF. Try a clearer scan, or paste the text instead.')
      const failed = results.filter((r) => r.error).length
      setData({ sourceText: text.slice(0, MAX_SOURCE_CHARS), sourceName: file.name })
      setWarnings([
        ...(truncated ? [`Only the first ${pages.length} of ${total} pages were read. Use the page range for the rest.`] : []),
        ...(failed ? [`${failed} page${failed === 1 ? '' : 's'} could not be read.`] : []),
        ...(text.length > MAX_SOURCE_CHARS ? [`The text is longer than ${MAX_SOURCE_CHARS.toLocaleString()} characters and was shortened.`] : []),
      ])
    } catch (e) { if (!e.cancelled) setError(e.message || 'The PDF could not be read.') } finally { setBusy(''); setProgress(''); abort.current = null }
  }

  /* ---- generate ---- */
  const run = () => {
    const r = convertNotes(d.sourceText, opt)
    setWarnings(r.warnings); setAskReplace(false); setAiMsg(null)
    if (!r.ok) return setError(r.warnings[0] || 'Nothing could be converted.')
    setError('')
    setData({ json: r.json, title: r.title || d.title, generatedAt: Date.now() })
    setUi({ p2jTab: 'preview' })
  }
  const generate = () => { if (json.trim() && !askReplace) setAskReplace(true); else run() }

  /* ---- exercises ---- */
  const setEx = (list) => setData({ json: withExercises(json, list) })
  const patchEx = (i, patch) => setEx(exercises.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const patchOpt = (i, n, v) => patchEx(i, { options: exercises[i].options.map((o, k) => (k === n ? v : o)) })
  const addEx = () => setEx([...exercises, normalizeExercise({ id: `ex${Date.now().toString(36)}`, kind: 'concept', question: '', options: ['', '', '', ''], correctIndex: 0 })])

  /* ---- insert into the chapter (existing block helpers → work with every student view) ---- */
  const insertNotes = () => {
    if (!check?.ok) return setError(`Fix the JSON first: ${check?.errors?.[0]?.message || 'it is empty.'}`)
    const b = newBlock('json'); b.title = titleOf(json) || 'Lesson Notes'; b.data = { ...b.data, json: notesOnly(json) }
    onInsertBlocks?.([b], 'JSON Content block added below this block')
  }
  const insertMcq = () => {
    if (!exercises.length) return setError('There are no exercises to insert yet.')
    if (exErrors.length) return setError(`Fix before inserting: ${exErrors[0]}`)
    const b = newBlock('mcq'); const t = `${titleOf(json) || d.title || 'Chapter'} — Practice`
    b.title = t; b.data = { ...b.data, title: t, description: 'Practice questions made from the notes.', questions: exercisesToMcqQuestions(exercises) }
    onInsertBlocks?.([b], 'MCQ Quiz block added below this block')
  }
  const insertBoth = () => { insertNotes(); insertMcq() }

  const copy = async (what, text) => { if (await copyText(text)) { setCopied(what); setTimeout(() => setCopied(''), 1800) } }
  const applyReply = () => {
    const r = applyAiReply(aiReply, json)
    if (!r.ok) return setAiMsg({ ok: false, text: r.error })
    setData({ json: r.json }); setAiReply(''); setAiMsg({ ok: true, text: 'The reply was applied. Check the Preview tab.' })
  }

  const hasJson = !!json.trim()
  const src = String(d.sourceText || '')

  return (
    <div className="editor-stack p2j-editor">
      {/* 1 · source */}
      <div className="ed-card">
        <div className="ed-card-head flex-wrap gap-2"><strong><LuFileUp aria-hidden="true" /> 1 · Source</strong></div>
        <div className="p2j-pad">
          <Field label="Block title"><input className="ui-input" value={d.title || ''} maxLength={120} onChange={(e) => setData({ title: e.target.value })} placeholder="e.g. JavaScript Basics — Notes" /></Field>
          <div className="p2j-row">
            <label className="btn ui-btn ui-btn-secondary btn-sm p2j-file">
              <LuFileText aria-hidden="true" /> {busy ? 'Reading…' : 'Upload PDF'}
              <input hidden type="file" accept="application/pdf,.pdf" disabled={!!busy} onChange={(e) => { readPdf(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <input className="ui-input p2j-range" value={range} onChange={(e) => setRange(e.target.value)} placeholder="Pages, e.g. 1-3, 5 (empty = all)" aria-label="Page range" />
            <select className="ui-input ui-select p2j-lang" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Scan language (only used for scanned pages)">
              {OCR_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
            {busy && <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => abort.current?.abort()}><LuX aria-hidden="true" /> Cancel</button>}
          </div>
          {busy && <p className="ui-hint" role="status">{progress}</p>}
          {d.sourceName && !busy && <p className="ui-hint">From PDF: <b>{d.sourceName}</b> — you can edit the text below.</p>}
          <Field label="…or paste your notes / lecture text" hint={`${src.length.toLocaleString()} / ${MAX_SOURCE_CHARS.toLocaleString()} characters. Headings, lists, tables and code are detected automatically.`}>
            <textarea className="ui-input p2j-source" rows={9} maxLength={MAX_SOURCE_CHARS} value={src} onChange={(e) => setData({ sourceText: e.target.value, sourceName: e.target.value ? d.sourceName : '' })} placeholder={'# Topic heading\nA variable is a named storage location.\n\nExample: Declaring a constant.\nconst city = \'Cuttack\';'} spellCheck={false} />
          </Field>
        </div>
      </div>

      {/* 2 · options */}
      <div className="ed-card">
        <div className="ed-card-head flex-wrap gap-2"><strong><LuWandSparkles aria-hidden="true" /> 2 · Options</strong></div>
        <div className="p2j-pad">
          <Tabs value={opt.mode} onChange={(v) => setOpt({ mode: v })} items={NOTES_MODES.map((m) => ({ value: m.value, label: m.label }))} size="sm" />
          <div className="p2j-toggles">
            <Toggle id="p2j-code" checked={opt.includeCode} onChange={(v) => setOpt({ includeCode: v })} label="Include <pre><code> & practical examples" />
            <Toggle id="p2j-ex" checked={opt.autoExercise} onChange={(v) => setOpt({ autoExercise: v })} label="Auto-generate exercise questions" />
            {opt.autoExercise && <NumberField value={opt.maxQuestions} onChange={(v) => setOpt({ maxQuestions: v })} min={1} max={30} label="Max questions" />}
          </div>
          <div className="p2j-row">
            {!askReplace
              ? <button type="button" className="btn ui-btn ui-btn-primary" onClick={generate} disabled={!src.trim()}><LuSparkles aria-hidden="true" /> {hasJson ? 'Generate again' : 'Generate structured JSON'}</button>
              : (
                <span className="cpp-confirm" role="alertdialog" aria-label="Confirm">
                  This replaces the current JSON and exercises (including your edits).
                  <button type="button" className="btn ui-btn ui-btn-danger btn-sm" onClick={run}>Yes, replace</button>
                  <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setAskReplace(false)}>Cancel</button>
                </span>
              )}
          </div>
          {opt.mode === 'bilingual' && <p className="ui-hint">Odia text that is already in your notes is placed next to its English text. Nothing is translated automatically — see the <b>AI helper</b> tab to fill the rest.</p>}
          {error && <p className="p2j-msg err" role="alert">{error}</p>}
          {warnings.map((w, i) => <p key={i} className="p2j-msg warn">{w}</p>)}
        </div>
      </div>

      {/* 3 · result */}
      {hasJson && (
        <div className="ed-card">
          <div className="ed-card-head flex-wrap gap-2">
            <strong><LuListChecks aria-hidden="true" /> 3 · Result</strong>
            <Tabs value={tab} onChange={(v) => setUi({ p2jTab: v })} items={TABS} size="sm" />
          </div>
          <div className="p2j-pad">
            {check && !check.ok && <p className="p2j-msg err" role="alert">JSON problem: {check.errors[0]?.message}{check.errors[0]?.line ? ` (line ${check.errors[0].line})` : ''}</p>}

            {tab === 'preview' && (
              <div className="p2j-preview">
                {studio ? <StudioView sections={studio.sections} theme={studio.theme} textStyle={studio.textStyle} blockId={block.id} full /> : <p className="ui-hint">The JSON cannot be shown until the error is fixed (JSON tab).</p>}
                <ExercisePractice exercises={exercises} defaultOpen />
              </div>
            )}

            {tab === 'exercises' && (
              <div className="p2j-exlist">
                {!exercises.length && <p className="ui-hint">No exercises yet. Turn on “Auto-generate exercise questions” and generate again, or add questions by hand.</p>}
                {exErrors.map((e, i) => <p key={i} className="p2j-msg warn">{e}</p>)}
                {exercises.map((q, i) => (
                  <div className="p2j-exedit" key={q.id}>
                    <div className="p2j-exedit-head"><b>Question {i + 1}</b><span className="pg-chip">{q.kind}</span>
                      <button type="button" className="btn ui-btn ui-btn-secondary btn-sm ms-auto" onClick={() => setEx(exercises.filter((_, k) => k !== i))} aria-label={`Delete question ${i + 1}`}><LuTrash2 aria-hidden="true" /></button>
                    </div>
                    <textarea className="ui-input" rows={2} value={q.question} onChange={(e) => patchEx(i, { question: e.target.value })} aria-label={`Question ${i + 1} text`} placeholder="Question (``` fences show code)" />
                    {q.options.map((o, n) => (
                      <label className="p2j-optedit" key={n}>
                        <input type="radio" name={`ok-${q.id}`} checked={q.correctIndex === n} onChange={() => patchEx(i, { correctIndex: n })} aria-label={`Option ${LETTERS[n]} is correct`} />
                        <span className="p2j-opt-l">{LETTERS[n]}</span>
                        <input className="ui-input" value={o} onChange={(e) => patchOpt(i, n, e.target.value)} placeholder={`Option ${LETTERS[n]}`} />
                      </label>
                    ))}
                    <textarea className="ui-input" rows={2} value={q.explanation} onChange={(e) => patchEx(i, { explanation: e.target.value })} placeholder="Explanation (English)" aria-label="Explanation" />
                    {opt.mode === 'bilingual' && <textarea className="ui-input" rows={2} lang="or" value={q.odiaExplanation} onChange={(e) => patchEx(i, { odiaExplanation: e.target.value })} placeholder="ଓଡ଼ିଆ ବ୍ୟାଖ୍ୟା (Odia explanation)" aria-label="Odia explanation" />}
                  </div>
                ))}
                <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={addEx}><LuPlus aria-hidden="true" /> Add question</button>
              </div>
            )}

            {tab === 'json' && (
              <Suspense fallback={<EditorFallback />}>
                <CodeEditor key={`p2j-${d.generatedAt || 0}`} lang="json" value={json} onChange={(v) => setData({ json: v })} height="420px" ariaLabel="Generated JSON" />
              </Suspense>
            )}

            {tab === 'ai' && (
              <div className="p2j-ai">
                <p className="ui-hint">The converter does not translate. To get Odia explanations, copy this prompt into any AI chat, then paste its reply below. English terms and code are kept as they are. Nothing leaves this page unless you paste it yourself.</p>
                <div className="p2j-row">
                  <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => copy('prompt', buildAiPrompt(json, { mode: opt.mode }))}><LuClipboardCopy aria-hidden="true" /> {copied === 'prompt' ? 'Copied!' : 'Copy AI prompt'}</button>
                  <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => copy('json', json)}><LuClipboardCopy aria-hidden="true" /> {copied === 'json' ? 'Copied!' : 'Copy JSON only'}</button>
                </div>
                <Field label="Paste the AI reply here">
                  <textarea className="ui-input p2j-source" rows={6} value={aiReply} onChange={(e) => setAiReply(e.target.value)} spellCheck={false} placeholder="{ … }" />
                </Field>
                <button type="button" className="btn ui-btn ui-btn-primary btn-sm" disabled={!aiReply.trim()} onClick={applyReply}>Apply reply</button>
                {aiMsg && <p className={`p2j-msg ${aiMsg.ok ? 'ok' : 'err'}`} role="status">{aiMsg.text}</p>}
              </div>
            )}

            <div className="p2j-row p2j-insert">
              <button type="button" className="btn ui-btn ui-btn-primary btn-sm" onClick={insertNotes} disabled={!check?.ok}><LuCirclePlus aria-hidden="true" /> Insert as JSON Content block</button>
              <button type="button" className="btn ui-btn ui-btn-primary btn-sm" onClick={insertMcq} disabled={!exercises.length}><LuCirclePlus aria-hidden="true" /> Insert questions as MCQ Quiz</button>
              <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={insertBoth} disabled={!check?.ok || !exercises.length}>Insert both</button>
            </div>
            <p className="ui-hint">This block itself also shows the notes + a practice exercise to students. Insert the separate blocks only if you want them as stand-alone content.</p>
          </div>
        </div>
      )}
    </div>
  )
}

/** Right-hand panel: what was made, quick insert buttons, save. */
export function PdfToJsonProps({ block, onSave, dirty, onInsertBlocks }) {
  const d = block.data || {}
  const json = String(d.json || '')
  const exercises = exercisesOf(json)
  const studio = studioFromJson(json)
  const ok = !!json.trim() && validateLessonJson(json).ok
  return (
    <div className="props p2j-props">
      <Section title="Result">
        {json.trim()
          ? <ul className="p2j-stats"><li><b>{studio?.sections.length ?? 0}</b> sections</li><li><b>{exercises.length}</b> exercises</li><li>JSON {ok ? 'is valid' : 'has an error'}</li></ul>
          : <p className="ui-hint">Add a PDF or paste text, then press “Generate structured JSON”.</p>}
      </Section>
      <Section title="Add to chapter">
        <button type="button" className="btn ui-btn ui-btn-secondary btn-sm w-100 mb-2" disabled={!ok} onClick={() => { const b = newBlock('json'); b.title = titleOf(json) || 'Lesson Notes'; b.data = { ...b.data, json: notesOnly(json) }; onInsertBlocks?.([b], 'JSON Content block added below this block') }}>Insert as JSON Content</button>
        <button type="button" className="btn ui-btn ui-btn-secondary btn-sm w-100" disabled={!exercises.length || validateExercises(exercises).length > 0} onClick={() => { const b = newBlock('mcq'); const t = `${titleOf(json) || d.title || 'Chapter'} — Practice`; b.title = t; b.data = { ...b.data, title: t, description: 'Practice questions made from the notes.', questions: exercisesToMcqQuestions(exercises) }; onInsertBlocks?.([b], 'MCQ Quiz block added below this block') }}>Insert as MCQ Quiz</button>
      </Section>
      <button className="btn ui-btn ui-btn-primary w-100 mt-3" onClick={onSave}><LuSave aria-hidden="true" /> {dirty ? 'Save Block' : 'Saved'}</button>
    </div>
  )
}

/** Read-only card for the chapter canvas (block not being edited). */
export function PdfToJsonSummary({ block }) {
  const d = block.data || {}
  const json = String(d.json || '')
  const studio = studioFromJson(json)
  const n = exercisesOf(json).length
  const heads = (studio?.sections || []).map((s) => String(s.heading || '').replace(/<[^>]*>/g, '').trim()).filter(Boolean).slice(0, 6)
  return (
    <div className="pg-summary p2j-summary">
      <div className="pg-summary-head"><strong>{d.title || 'PDF / Text to JSON'}</strong><span className="pg-chip">PDF / Text → JSON</span></div>
      {json.trim()
        ? <><p className="ui-hint mb-1">{studio?.sections.length ?? 0} sections · {n} exercise{n === 1 ? '' : 's'}</p>{heads.length > 0 && <ul className="p2j-heads">{heads.map((h, i) => <li key={i}>{h}</li>)}</ul>}</>
        : <p className="ui-hint mb-0">Nothing generated yet — open this block to upload a PDF or paste notes.</p>}
    </div>
  )
}
