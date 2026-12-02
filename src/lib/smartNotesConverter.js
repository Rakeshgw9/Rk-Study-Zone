/* "PDF / Text to JSON + Auto Exercise" — the smart notes converter. Pure functions (no React, no DOM, no network), so the same code runs in the
 * builder, on the server-less student page and in plain Node tests.
 *
 *   convertNotes(text, options) → { ok, title, json, exercises, stats, warnings }
 *
 * `json` is a JSON Studio lesson ({ type:'studio', title, theme, sections:[…], exercises:[…] }) — the same schema as the "JSON Content" block
 * (jsonLesson.js / jsonStudio.js validate it), so it can be inserted as a JSON Content block unchanged.
 *
 * WHAT IT DOES (deterministic — the same text always gives the same result):
 *  - splits the text by headings into topic sections (markdown #, "Chapter 2:", "1.2 Variables", ALL CAPS, Title Case …)
 *  - keeps every English / technical term exactly as written; text is never reworded or summarised
 *  - detects code (fenced ``` blocks and un-fenced code runs) and stores it as ```lang fences → <pre><code> cards on the lesson page
 *  - turns "Example: …" paragraphs, code listings and "Syntax: …" rules into example / formula sections
 *  - pairs Odia text that is ALREADY in the source with the English text before it (odiaText / odiaHeading / odiaExplain / odiaExplanation)
 *  - builds practice questions from the notes (definitions, fill-in-the-blank, syntax checks, list/concept questions)
 *
 * WHAT IT DOES NOT DO: translate. English-only notes get EMPTY Odia fields; buildAiPrompt() / applyAiReply() are the optional,
 * copy-and-paste way to have an AI fill them in while the English terms stay untouched. */
import { cleanOcrText, structureOcrText } from './notesFormatter'
import { DEFAULT_THEME, buildStudioJson, normalizeSection } from './jsonStudio'
import { validateLessonJson } from './jsonLesson'
import { blankQuestion } from './mcq'
import { detectCodeLang, escapeText, splitFences } from './richText'

export const MAX_SOURCE_CHARS = 60000
export const DEFAULT_PDF2JSON_OPTIONS = { mode: 'bilingual', includeCode: true, autoExercise: true, maxQuestions: 10 }
export const NOTES_MODES = [
  { value: 'bilingual', label: 'Bilingual (English + Odia explanation)' },
  { value: 'english', label: 'English only' },
]

/** Fresh data object for newBlock('pdfToJson'). */
export const defaultPdfToJsonData = () => ({ title: 'PDF / Text to JSON', sourceText: '', sourceName: '', options: { ...DEFAULT_PDF2JSON_OPTIONS }, json: '', generatedAt: null })

export function normalizeOptions(o) {
  const x = o && typeof o === 'object' ? o : {}
  const n = Math.round(Number(x.maxQuestions))
  return { mode: x.mode === 'english' ? 'english' : 'bilingual', includeCode: x.includeCode !== false, autoExercise: x.autoExercise !== false, maxQuestions: Number.isFinite(n) ? Math.max(1, Math.min(30, n)) : DEFAULT_PDF2JSON_OPTIONS.maxQuestions }
}

/* ------------------------------------------------------------------ small helpers */
const words = (s) => (String(s).match(/\S+/g) || []).length
const sq = (s) => String(s || '').replace(/\s+/g, ' ').trim()
const ODIA_CHAR = /[\u0B00-\u0B7F]/g
/** Share of Odia letters among all letters of a text (0 … 1). */
export function odiaRatio(s = '') {
  const letters = String(s).match(/\p{L}/gu) || []
  if (!letters.length) return 0
  return (String(s).match(ODIA_CHAR) || []).length / letters.length
}
export const isOdiaText = (s = '') => odiaRatio(s) >= 0.4

/** Seeded PRNG (mulberry32) — "random" distractors / option order are the same every time for the same notes. */
function seeded(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  let a = h >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const shuffle = (arr, rnd) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }

const dedent = (lines) => {
  const ind = lines.filter((l) => l.trim()).map((l) => /^[ ]*/.exec(l)[0].length)
  const min = ind.length ? Math.min(...ind) : 0
  return lines.map((l) => l.slice(min))
}

/* ------------------------------------------------------------------ 1 · code detection */
const KW = /^\s*(?:const|let|var|function|async|await|return|import|export|class|if|else|for|while|switch|case|break|try|catch|def|elif|print|public|private|protected|static|void|int|float|double|String|console|document|window|SELECT|INSERT|UPDATE|DELETE|CREATE)\b/
const TAG_LINE = /^<\/?[a-z][\w-]*(\s[^<>]*)?\/?>/i

/** How "code-like" one line is (≥ 2 = code). Prose sentences score ≤ 0. */
export function codeScore(line) {
  const t = String(line).trim()
  if (!t) return 0
  if (/^(syntax|general\s+syntax|general\s+form|format|rule|examples?|for\s+example)\s*[:\-–—]/i.test(t)) return 0 // "Syntax: …" / "Example: …" lead-ins are notes, not code
  let s = 0
  if (/[{};]$/.test(t)) s += 2
  if (/^[}\])]+[;,]?$/.test(t)) s += 3
  if (KW.test(line) && /[(=;{:]|\.\w+/.test(t)) s += 2
  if (TAG_LINE.test(t) && />$/.test(t)) s += 3
  else if (TAG_LINE.test(t)) s += 2
  if (/=>|===|!==|&&|\|\||\+\+|<=|>=|\)\s*\{|\(\)/.test(t) && /[()=]/.test(t)) s += 1
  if (/^[.#@:][\w-]+.*\{$/.test(t) || /^[a-z-]+\s*:\s*[^;]+;$/i.test(t)) s += 2
  if (/^(\t| {2,})\S/.test(line)) s += 1
  const w = (t.match(/[A-Za-z]{2,}/g) || []).length
  if (/[.!?:]$/.test(t) && w >= 7 && !/[{};=<>]/.test(t)) s -= 3
  if (w >= 12 && !/[{};=<>()]/.test(t)) s -= 2
  return s
}

/** Plain text → [{ kind:'prose', text } | { kind:'code', lang, text }] in reading order. */
export function splitCode(text, { detect = true } = {}) {
  const out = []
  const pushProse = (t) => { if (t.trim()) out.push({ kind: 'prose', text: t }) }
  for (const seg of splitFences(text)) {
    if (seg.code) { if (seg.text.trim()) out.push({ kind: 'code', lang: seg.lang || '', text: seg.text }); continue }
    if (!detect) { pushProse(seg.text); continue }
    const lines = seg.text.split('\n')
    const score = lines.map(codeScore)
    const inRun = new Array(lines.length).fill(false)
    let i = 0
    while (i < lines.length) {
      if (score[i] < 2) { i++; continue }
      let j = i; let total = 0; let strong = 0; let last = i
      while (j < lines.length) {
        if (score[j] >= 2) { total += score[j]; if (score[j] >= 3) strong++; last = j; j++; continue }
        if (!lines[j].trim()) { // one blank line inside a listing is allowed when code continues after it
          if (j + 1 < lines.length && score[j + 1] >= 2) { j++; continue }
          break
        }
        if (/^(\t| {2,})\S/.test(lines[j]) && score[j] >= 0 && j > i) { last = j; j++; continue } // indented body line of the running listing
        break
      }
      const n = last - i + 1
      if ((n >= 2 && total >= 5) || (n === 1 && score[i] >= 4) || strong >= 1 && n >= 2) for (let k = i; k <= last; k++) inRun[k] = true
      i = Math.max(j, i + 1)
    }
    let buf = []; let mode = null
    const flush = () => {
      if (!buf.length) return
      if (mode === 'code') { const body = dedent(buf).join('\n').replace(/^\n+|\s+$/g, ''); if (body) out.push({ kind: 'code', lang: '', text: body }) } else pushProse(buf.join('\n'))
      buf = []
    }
    lines.forEach((l, k) => { const m = inRun[k] ? 'code' : 'prose'; if (m !== mode) { flush(); mode = m } buf.push(l) })
    flush()
  }
  return out.map((c) => (c.kind === 'code' ? { ...c, lang: c.lang || detectCodeLang(c.text).id } : c))
}

/* ------------------------------------------------------------------ 2 · structure (headings, paragraphs, lists, tables, code) */
const MD_HEAD = /^(#{1,6})\s+(.{1,100}?)\s*#*$/
const WORD_HEAD = /^(chapter|unit|lesson|topic|module|section|part)\s+(\d+|[ivxlc]+)\s*[:.\-–—]?\s*(.*)$/i
const NUM_HEAD = /^(\d+(?:\.\d+){0,2})[.)]?\s+(\S.{2,80})$/
const SENT_END = /[.!?।:;,]["')\]]?$/

/** A line that is clearly a heading on its own (before the generic OCR heading heuristics run). */
function explicitHeading(line, prev, next) {
  const t = line.trim()
  let m = MD_HEAD.exec(t)
  if (m) return { text: m[2].trim(), level: Math.min(m[1].length, 3) }
  m = WORD_HEAD.exec(t)
  if (m && t.length <= 90 && !SENT_END.test(t) && words(t) <= 12) return { text: t.replace(/\s*[:.\-–—]\s*$/, ''), level: /^(chapter|unit|module)$/i.test(m[1]) ? 1 : 2 }
  m = NUM_HEAD.exec(t)
  if (m && !prev.trim() && !SENT_END.test(t) && words(m[2]) <= 10 && /^[A-Z\u0B00-\u0B7F]/.test(m[2])) {
    const nextNum = /^(\d+)[.)]\s+\S/.exec(next.trim()) // "1. Run / 2. Walk" is a list, not two headings
    if (!nextNum) return { text: t, level: m[1].includes('.') ? 3 : 2 }
  }
  return null
}

/** prose text → blocks: { kind:'heading', text, level } | paragraph | list | table  (see notesFormatter.structureOcrText) */
const LIST_LINE = /^\s*(?:[•●▪◦‣∙·*]|[-–—]\s|\(?\d{1,3}[.)]\s)/
/** A line that switches between English and Odia (without a blank line) starts a new paragraph, so each language pairs separately. */
function splitLanguageSwitch(raw) {
  const out = []; let prev = null
  raw.split('\n').forEach((l) => {
    if (!l.trim()) { out.push(l); prev = null; return }
    const od = isOdiaText(l)
    if (prev !== null && od !== prev && !LIST_LINE.test(l)) out.push('')
    out.push(l); prev = od
  })
  return out.join('\n')
}
function proseBlocks(text) {
  const lines = splitLanguageSwitch(cleanOcrText(text)).split('\n')
  const out = []
  let run = []
  const flush = () => { if (run.some((l) => l.trim())) out.push(...structureOcrText(run.join('\n'))); run = [] }
  lines.forEach((line, i) => {
    const h = line.trim() ? explicitHeading(line, i === 0 ? '' : lines[i - 1], lines[i + 1] || '') : null
    if (h) { flush(); out.push({ kind: 'heading', text: h.text, level: h.level }) } else run.push(line)
  })
  flush()
  return out
}

export function structureNotes(text, { includeCode = true } = {}) {
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(/[\u00a0\u200b]/g, ' ').replace(/\t/g, '  ')
  const blocks = []
  for (const chunk of splitCode(src, { detect: includeCode })) {
    if (chunk.kind === 'code') blocks.push({ kind: 'code', lang: chunk.lang, text: chunk.text })
    else blocks.push(...proseBlocks(chunk.text))
  }
  return blocks
}

/* ------------------------------------------------------------------ 3 · text → Studio text fields */
const INLINE_RE = /`([^`\n]+)`|\b(use[A-Z][A-Za-z0-9]+)\b|\b((?:console|document|window|Math|JSON|Array|Object|Promise)\.[A-Za-z]+)(\(\))?|\b([A-Za-z_$][\w$]*\(\))|\b(const|var)\b(?=\s+[A-Za-z_$])|(===|!==|=>)/g

/** One paragraph → the text stored in a Studio field. Plain when nothing needs escaping; otherwise safe markup with `<code>` pills for code words
 *  (a literal "<div>" in notes must NOT be parsed as HTML by the lesson renderer, so it is stored as an escaped entity). */
export function toStudioText(text, { includeCode = true } = {}) {
  const raw = String(text ?? '').trim()
  if (!raw) return ''
  const hasInline = includeCode ? INLINE_RE.test(raw) : /`[^`\n]+`/.test(raw)
  INLINE_RE.lastIndex = 0
  if (!hasInline && !/[<>&]/.test(raw)) return raw
  let out = ''; let last = 0; let m
  const re = includeCode ? INLINE_RE : /`([^`\n]+)`/g
  re.lastIndex = 0
  while ((m = re.exec(raw))) {
    out += escapeText(raw.slice(last, m.index))
    out += `<code>${escapeText(m[1] ?? m[0])}</code>`
    last = m.index + m[0].length
  }
  return out + escapeText(raw.slice(last))
}

const fence = (lang, code) => `\`\`\`${/^[a-z0-9+#-]{1,16}$/i.test(lang) ? lang : ''}\n${String(code).replace(/\s+$/, '')}\n\`\`\``

const EXAMPLE_LEAD = /^(?:(?:worked\s+|practical\s+|real[- ]world\s+|real\s+life\s+)?examples?(?:\s*\d+)?|for\s+example|for\s+instance|e\.g\.?|eg|practical(?:\s+use)?|real[- ]world(?:\s+use)?)\s*[:.\-–—)]\s*(.*)$/is
const SYNTAX_LEAD = /^(syntax|general\s+syntax|general\s+form|format|rule)\s*[:\-–—]\s*(.+)$/is

/* ------------------------------------------------------------------ 4 · blocks → Studio sections (+ the facts the exercises need) */
function buildSections(blocks, { bilingual, includeCode }) {
  const sections = []
  const facts = { definitions: [], lists: [], codes: [], sentences: [], bold: [] }
  let title = ''
  let heading = ''; let odiaHeading = ''; let topic = ''
  let pendingHeading = false
  let cur = null // the heading_paragraph section paragraphs are appended to
  let last = null // { set(odiaText) } — the last English item an Odia paragraph can be attached to
  let droppedOdia = 0; let pairs = 0
  const text = (s) => toStudioText(s, { includeCode })
  const take = () => { const h = pendingHeading ? { heading, odiaHeading } : { heading: '', odiaHeading: '' }; pendingHeading = false; return h }
  const add = (s) => { sections.push(s); cur = s.type === 'heading_paragraph' ? s : null; return s }
  const attachOdia = (t) => {
    if (!bilingual) { droppedOdia++; return true }
    if (last) { last.set(text(t)); last = null; pairs++; return true }
    return false
  }
  const noteSentences = (t) => { sq(t).split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).forEach((x) => { if (x.length >= 20) facts.sentences.push({ text: x, topic }) }) }

  blocks.forEach((b, bi) => {
    if (b.kind === 'heading') {
      const first = !sections.length && !title && !pendingHeading
      if (first && b.level === 1 && blocks.slice(bi + 1).some((x) => x.kind === 'heading')) {
        title = b.text
        add({ type: 'structured_header', label: 'Notes', heading: b.text })
        last = { set: (v) => { sections[0].odiaHeading = v } }
        return
      }
      if (pendingHeading) add({ type: 'structured_header', ...take() }) // two headings in a row → the first one stands alone
      heading = b.text; odiaHeading = ''; topic = b.text; pendingHeading = true; cur = null
      last = { set: (v) => { odiaHeading = v } }
      return
    }
    if (b.kind === 'paragraph') {
      const t = b.text
      if (isOdiaText(t)) {
        if (attachOdia(t)) return
        // Odia text with no English before it: keep it as its own paragraph (bilingual mode only reaches this branch)
        const h = take(); const s = cur || add({ type: 'heading_paragraph', ...h, paragraphs: [] }); s.paragraphs.push({ text: text(t), odiaText: '' }); return
      }
      const sx = SYNTAX_LEAD.exec(t)
      if (sx && words(sx[2]) <= 40) {
        const f = { expression: text(sx[2]), explanation: '', odiaExplain: '' }
        add({ type: 'callout_formula', label: 'Syntax', ...take(), formulas: [f] })
        last = { set: (v) => { f.odiaExplain = v } }
        return
      }
      const ex = EXAMPLE_LEAD.exec(t)
      if (ex && ex[1].trim()) {
        const e = { id: `e${sections.length + 1}`, title: /^for\s|^e\.?g/i.test(t) ? 'Example' : (/^(\w+[\s-]*){1,3}/.exec(t)?.[0] || 'Example').replace(/[:.\-–—)\s]+$/, '').replace(/^./, (c) => c.toUpperCase()), detail: text(ex[1]), odiaExplain: '' }
        add({ type: 'heading_example', label: 'Example', ...take(), examples: [e] })
        last = { set: (v) => { e.odiaExplain = v } }
        noteSentences(ex[1])
        return
      }
      const h = take()
      const s = cur && !h.heading ? cur : add({ type: 'heading_paragraph', ...h, paragraphs: [] })
      const p = { text: text(t), odiaText: '' }
      s.paragraphs.push(p)
      last = { set: (v) => { p.odiaText = v } }
      noteSentences(t)
      ;(t.match(/\*\*([^*]{2,40})\*\*/g) || []).forEach((m) => facts.bold.push(m.slice(2, -2)))
      return
    }
    if (b.kind === 'list') {
      // an Odia-only list right after an English one (same length) = its translation, item by item
      const prev = sections[sections.length - 1]
      if (b.items.length && b.items.every(isOdiaText)) {
        if (!bilingual) { droppedOdia += b.items.length; return }
        if (prev?.type === 'heading_list' && prev.items.length === b.items.length && prev.items.every((i) => !i.odiaText)) { b.items.forEach((x, k) => { prev.items[k].odiaText = text(x) }); pairs += b.items.length; return }
      }
      const items = []
      b.items.forEach((x) => {
        if (isOdiaText(x) && items.length && !items[items.length - 1].odiaText) { if (bilingual) { items[items.length - 1].odiaText = text(x); pairs++ } else droppedOdia++; return }
        items.push({ text: text(x), odiaText: '' })
      })
      const h = take()
      add({ type: 'heading_list', ...h, listStyle: b.ordered ? 'numbered' : 'bullet', items })
      facts.lists.push({ heading: h.heading || topic, items: b.items.filter((x) => !isOdiaText(x)).map(sq) })
      b.items.forEach((x) => { if (!isOdiaText(x)) noteSentences(x) })
      last = null
      return
    }
    if (b.kind === 'table') {
      const [head, ...rows] = b.rows
      add({ type: 'heading_table', ...take(), headers: head.map((c) => text(c)), rows: rows.map((r) => r.map((c) => text(c))) })
      last = null
      return
    }
    if (b.kind === 'code') {
      const prev = sections[sections.length - 1]
      // "Example: …" / "… :" right before the code is the introduction of this worked example
      const lead = prev?.type === 'heading_example' && prev.examples.length === 1 && !prev.examples[0].detail.includes('```') && cur === null ? prev : null
      const block = fence(b.lang, b.text)
      if (lead && /[:：]\s*$/.test(lead.examples[0].detail) || (lead && /^(Example|Practical|Real)/i.test(lead.examples[0].title) && !/```/.test(lead.examples[0].detail))) {
        lead.examples[0].detail = `${lead.examples[0].detail}\n${block}`
        last = { set: (v) => { lead.examples[0].odiaExplain = v } }
      } else {
        const e = { id: `e${sections.length + 1}`, title: 'Code example', detail: block, odiaExplain: '' }
        add({ type: 'heading_example', label: 'Code', ...take(), examples: [e] })
        last = { set: (v) => { e.odiaExplain = v } }
      }
      facts.codes.push({ lang: b.lang, text: b.text, topic })
    }
  })
  if (pendingHeading) add({ type: 'structured_header', ...take() })
  return { sections, facts, title, droppedOdia, pairs }
}

/* ------------------------------------------------------------------ 5 · definitions → key terms table */
const PRONOUN = /^(it|this|that|these|those|there|he|she|they|we|you|i|here|what|which|when|where|who|how|if|so|also|then|each|every|some|many|most|all)\b/i
const DEF_VERB = '(is defined as|can be defined as|is known as|is called|refers to|means|is|are)'
const DEF_RE = new RegExp(`^((?:(?:A|An|The)\\s+)?)([A-Za-z][A-Za-z0-9+#./\\- ()]{1,45}?)\\s+${DEF_VERB}\\s+(.{15,230})$`)
const COLON_RE = /^([A-Z][A-Za-z0-9+#./\- ()]{1,38}?)\s*[:–—]\s+(.{18,230})$/

export function extractDefinitions(facts, listItems = []) {
  const out = []; const seen = new Set()
  const consider = (sentence, topic, colonOk) => {
    const s = sq(sentence).replace(/[.]+$/, '')
    let term; let article = ''; let verb = 'is'; let def
    let m = DEF_RE.exec(s)
    if (m && !PRONOUN.test(m[2]) && words(m[2]) <= 5 && !/\b(and|or|but|because|which|that)\b/i.test(m[2])) { article = m[1].trim().toLowerCase(); term = m[2].trim(); verb = m[3]; def = m[4].trim() }
    else if (colonOk && (m = COLON_RE.exec(s)) && words(m[1]) <= 4 && !PRONOUN.test(m[1])) { term = m[1].trim(); def = m[2].trim() }
    else return
    if (words(def) < 3 || seen.has(term.toLowerCase())) return
    seen.add(term.toLowerCase())
    out.push({ term, article, verb, def: def.replace(/\s+/g, ' '), sentence: `${s}.`, topic })
  }
  facts.sentences.forEach((x) => consider(x.text, x.topic, true))
  listItems.forEach((x) => consider(x.text, x.topic, true))
  return out
}

/* ------------------------------------------------------------------ 6 · auto-exercises */
const HTML_TAGS = { h1: 'the main heading', h2: 'a sub-heading', p: 'a paragraph', a: 'a link', img: 'an image', ul: 'an unordered (bullet) list', ol: 'an ordered (numbered) list', button: 'a button', input: 'an input box', table: 'a table' }
const CSS_PROPS = { color: 'the text colour', 'background-color': 'the background colour', 'font-size': 'the size of the text', margin: 'the space outside an element', padding: 'the space inside an element', 'border-radius': 'rounded corners', display: 'how an element is displayed' }
const HOOKS = ['useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'useContext']
const unique = (arr) => [...new Set(arr)]
const clip = (s, n = 140) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s)

function mk(kind, question, correct, wrong, explanation, topic, rnd, extra = {}) {
  const wr = unique(wrong.filter((w) => w && w !== correct)).slice(0, 3)
  if (wr.length < 1) return null
  const options = shuffle([correct, ...wr], rnd)
  return { kind, question, options, correctIndex: options.indexOf(correct), explanation, odiaExplanation: '', topic: topic || '', ...extra }
}

function definitionQuestions(defs, rnd) {
  const out = []
  defs.forEach((d, i) => {
    const subject = `${d.article ? `${d.article} ` : ''}${d.term}`
    const q = d.verb === 'means' ? `What does ${subject} mean?` : d.verb === 'refers to' ? `What does ${subject} refer to?` : `What is ${subject}?`
    const others = defs.filter((_, k) => k !== i).map((x) => clip(x.def))
    if (others.length >= 3) {
      out.push(mk('definition', q, clip(d.def), shuffle(others, rnd), d.sentence, d.topic, rnd))
    } else {
      const wrong = others[0] || ''
      // too few other definitions for real distractors → a True / False statement, one true and one false
      const stmt = (t, df) => `${d.article ? `${d.article[0].toUpperCase()}${d.article.slice(1)} ` : ''}${d.article ? d.term : d.term} ${d.verb} ${df}.`
      out.push(mk('truefalse', `True or False: ${stmt(d.term, clip(d.def))}`, 'True', ['False'], d.sentence, d.topic, () => 0))
      if (wrong) out.push(mk('truefalse', `True or False: ${stmt(d.term, wrong)}`, 'False', ['True'], d.sentence, d.topic, () => 0))
    }
  })
  return out.filter(Boolean)
}

function fillQuestions(facts, defs, usedSentences, rnd) {
  const pool = unique([...defs.map((d) => d.term), ...facts.bold, ...facts.sentences.flatMap((s) => (s.text.match(/`([^`\n]{2,24})`/g) || []).map((x) => x.slice(1, -1)))].map(sq).filter((t) => t.length >= 2 && t.length <= 30 && !isOdiaText(t)))
  if (pool.length < 4) return []
  const out = []
  facts.sentences.forEach((s0) => {
    let s = s0
    if (usedSentences.has(s.text) || s.text.length < 35 || s.text.length > 220 || isOdiaText(s.text)) return
    s = { ...s, text: s.text.replace(/`/g, '') } // the blank must not sit inside backticks
    const term = pool.find((t) => new RegExp(`(?:^|[^A-Za-z0-9_])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`).test(s.text) && !s.text.startsWith(t))
    if (!term) return
    const blank = s.text.replace(new RegExp(`(^|[^A-Za-z0-9_])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`), '$1_____')
    const wrong = shuffle(pool.filter((t) => t !== term && !s.text.includes(t)), rnd)
    const q = mk('fill', `Fill in the blank: ${blank}`, term, wrong, s.text, s.topic, rnd)
    if (q) { out.push(q); usedSentences.add(s.text) }
  })
  return out
}

function syntaxQuestions(codes, rnd) {
  const out = []
  codes.forEach((c) => {
    const code = c.text; const block = fence(c.lang, code); const lang = c.lang
    let q = null
    let m
    if ((lang === 'js' || lang === 'jsx') && /use(State|Effect|Ref|Memo|Callback|Context)\b/.test(code)) {
      const hook = /use(?:State|Effect|Ref|Memo|Callback|Context)/.exec(code)[0]
      q = mk('syntax', `Which React hook is used in this code?\n${block}`, hook, HOOKS.filter((h) => h !== hook), `The code calls ${hook}().`, c.topic, rnd)
    } else if ((lang === 'js' || lang === 'jsx') && (m = /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.exec(code))) {
      q = mk('syntax', `In the code below, which keyword declares \`${m[2]}\`?\n${block}`, m[1], ['const', 'let', 'var', 'function'].filter((k) => k !== m[1]), `\`${m[2]}\` is declared with ${m[1]}.`, c.topic, rnd)
    } else if ((lang === 'js') && (m = /console\.log\(\s*(['"])([^'"\n]{1,40})\1\s*\)/.exec(code))) {
      const lit = m[2]
      q = mk('syntax', `What does the first console.log in this code print?\n${block}`, lit, [lit === lit.toUpperCase() ? lit.toLowerCase() : lit.toUpperCase(), 'undefined', 'An error', `${lit} !`], `console.log prints the text exactly: ${lit}`, c.topic, rnd)
    } else if (lang === 'html' && (m = new RegExp(`<(${Object.keys(HTML_TAGS).join('|')})[\\s>]`, 'i').exec(code))) {
      const tag = m[1].toLowerCase()
      q = mk('syntax', `In the code below, which tag creates ${HTML_TAGS[tag]}?\n${block}`, `<${tag}>`, shuffle(Object.keys(HTML_TAGS).filter((t) => t !== tag), rnd).map((t) => `<${t}>`), `The <${tag}> tag creates ${HTML_TAGS[tag]}.`, c.topic, rnd)
    } else if (lang === 'css' && (m = new RegExp(`(?:^|[\\s{;])(${Object.keys(CSS_PROPS).join('|')})\\s*:`).exec(code))) {
      const prop = m[1]
      q = mk('syntax', `Which CSS property in this code controls ${CSS_PROPS[prop]}?\n${block}`, prop, shuffle(Object.keys(CSS_PROPS).filter((p) => p !== prop), rnd), `\`${prop}\` controls ${CSS_PROPS[prop]}.`, c.topic, rnd)
    }
    if (q) out.push(q)
  })
  return out
}

function listQuestions(lists, rnd) {
  const good = lists.filter((l) => l.items.length >= 3 && l.heading)
  const out = []
  good.forEach((l, i) => {
    const other = good.filter((_, k) => k !== i).flatMap((x) => x.items).filter((x) => !l.items.includes(x))
    if (!other.length) return
    const intruder = clip(other[Math.floor(rnd() * other.length)], 80)
    const items = shuffle(l.items, rnd).slice(0, 3).map((x) => clip(x, 80))
    out.push(mk('concept', `Which of the following does NOT belong to “${l.heading.replace(/[:.]$/, '')}”?`, intruder, items, `“${l.heading}” includes: ${l.items.map((x) => clip(x, 50)).join('; ')}.`, l.heading, rnd))
  })
  return out.filter(Boolean)
}

/** Questions for the notes. `ctx` = { facts, definitions, seedText }. Mixed in the order definitions → syntax → fill-in-the-blank → concept. */
export function generateExercises(ctx, { maxQuestions = 10 } = {}) {
  const rnd = seeded(ctx.seedText || 'rk')
  const used = new Set(ctx.definitions.map((d) => d.sentence.replace(/[.]$/, '')))
  const defQ = definitionQuestions(ctx.definitions, rnd)
  const synQ = syntaxQuestions(ctx.facts.codes, rnd)
  const fillQ = fillQuestions({ ...ctx.facts, sentences: ctx.facts.sentences.filter((s) => !used.has(sq(s.text).replace(/[.]$/, ''))) }, ctx.definitions, new Set(), rnd)
  const conQ = listQuestions(ctx.facts.lists, rnd)
  const groups = [defQ, synQ, fillQ, conQ].map((g) => [...g])
  const picked = []
  while (picked.length < maxQuestions && groups.some((g) => g.length)) groups.forEach((g) => { if (picked.length < maxQuestions && g.length) picked.push(g.shift()) })
  const seenQ = new Set()
  return picked.filter((q) => (seenQ.has(q.question) ? false : seenQ.add(q.question))).map((q, i) => normalizeExercise({ ...q, id: `ex${i + 1}` }))
}

/** Any value → a complete exercise (≥ 2 text options, a valid correctIndex). */
export function normalizeExercise(x, i = 0) {
  const o = x && typeof x === 'object' ? x : {}
  let options = (Array.isArray(o.options) ? o.options : []).map((v) => String(v ?? ''))
  while (options.length < 2) options.push('')
  options = options.slice(0, 6)
  const ci = Math.round(Number(o.correctIndex ?? o.answer))
  return {
    id: String(o.id || `ex${i + 1}`), kind: String(o.kind || 'concept'),
    question: String(o.question ?? ''), odiaQuestion: String(o.odiaQuestion ?? ''),
    options, correctIndex: Number.isFinite(ci) && ci >= 0 && ci < options.length ? ci : 0,
    explanation: String(o.explanation ?? ''), odiaExplanation: String(o.odiaExplanation ?? ''), topic: String(o.topic ?? ''),
  }
}

/** Problems with an exercise list (empty array = fine). */
export function validateExercises(list) {
  const errs = []
  ;(Array.isArray(list) ? list : []).forEach((x, i) => {
    const n = i + 1
    if (!String(x?.question || '').trim()) errs.push(`Question ${n}: the question text is empty.`)
    const opts = (x?.options || []).map((v) => String(v).trim())
    if (opts.filter(Boolean).length < 2) errs.push(`Question ${n}: needs at least two options.`)
    else if (new Set(opts.filter(Boolean)).size !== opts.filter(Boolean).length) errs.push(`Question ${n}: two options are identical.`)
    if (!(x?.correctIndex >= 0 && x.correctIndex < opts.length) || !opts[x.correctIndex]) errs.push(`Question ${n}: choose the correct option.`)
  })
  return errs
}

/** Exercises → the question objects of an "MCQ Quiz" block (answer = index of the correct option). */
export function exercisesToMcqQuestions(list) {
  return (Array.isArray(list) ? list : []).map(normalizeExercise).map((x) => {
    const options = x.options.map((o) => o.trim()).filter(Boolean)
    const correct = x.options[x.correctIndex]?.trim()
    return blankQuestion({
      question: x.question, odiaQuestion: x.odiaQuestion, options, odiaOptions: options.map(() => ''),
      answer: Math.max(0, options.indexOf(correct)), explanation: x.explanation, odiaExplanation: x.odiaExplanation,
      optionExplanations: options.map(() => ''), odiaOptionExplanations: options.map(() => ''), difficulty: 'Medium', subject: x.topic,
    })
  })
}

/* ------------------------------------------------------------------ 7 · the converter */
/**
 * Notes text → { ok, title, json, exercises, stats, warnings }.  Never throws; `ok:false` + `warnings` when there is nothing to convert.
 * options: { mode:'bilingual'|'english', includeCode, autoExercise, maxQuestions }
 */
export function convertNotes(text, options) {
  const opt = normalizeOptions(options)
  const warnings = []
  let src = String(text || '').trim()
  if (!src) return { ok: false, title: '', json: '', exercises: [], stats: emptyStats(), warnings: ['There is no text to convert. Upload a PDF or paste your notes first.'] }
  if (src.length > MAX_SOURCE_CHARS) { src = src.slice(0, MAX_SOURCE_CHARS); warnings.push(`The text is longer than ${MAX_SOURCE_CHARS.toLocaleString()} characters; only the first part was converted. Convert the rest as a second block.`) }

  const bilingual = opt.mode === 'bilingual'
  const blocks = structureNotes(src, { includeCode: opt.includeCode })
  const { sections, facts, title: docTitle, droppedOdia, pairs } = buildSections(blocks, { bilingual, includeCode: opt.includeCode })
  if (!sections.length) return { ok: false, title: '', json: '', exercises: [], stats: emptyStats(), warnings: [...warnings, 'No readable text was found in the notes.'] }

  // definitions (also feed a "Key Terms" table when there are enough of them)
  const listItems = facts.lists.flatMap((l) => l.items.map((t) => ({ text: t, topic: l.heading })))
  const definitions = extractDefinitions(facts, listItems)
  if (definitions.length >= 3) {
    sections.push({ type: 'heading_table', label: 'Revision', heading: 'Key Terms', headers: ['Term', 'Meaning'], rows: definitions.slice(0, 12).map((d) => [toStudioText(d.term, { includeCode: opt.includeCode }), toStudioText(clip(d.def, 160), { includeCode: opt.includeCode })]) })
  }

  const title = docTitle || sq(sections.find((s) => s.heading)?.heading || '') || 'Notes'
  const sec = sections.map((s, i) => ({ ...normalizeSection(s, i), id: `sec-${i + 1}` }))
  const base = JSON.parse(buildStudioJson({ title }, sec, DEFAULT_THEME))

  let exercises = []
  if (opt.autoExercise) {
    exercises = generateExercises({ facts, definitions, seedText: src }, { maxQuestions: opt.maxQuestions })
    if (!exercises.length) warnings.push('Not enough definitions, terms or code in the notes to build exercises automatically. Add questions by hand in the Exercises tab.')
    // an Odia explanation that was already in the notes travels with its question
    exercises.forEach((q) => { const hit = sec.flatMap((s) => (s.paragraphs || [])).find((p) => p.odiaText && sq(p.text).includes(sq(q.explanation).slice(0, 40))); if (hit && bilingual) q.odiaExplanation = hit.odiaText })
  }
  base.exercises = exercises
  const json = JSON.stringify(base, null, 2)

  if (bilingual && !pairs) warnings.push('No Odia text was found in the notes, so the Odia fields are empty. Type the Odia explanations in the JSON tab, or use “Copy AI prompt” to have them written for you (English terms stay as they are).')
  else if (bilingual) warnings.push(`${pairs} Odia ${pairs === 1 ? 'passage was' : 'passages were'} matched with the English text before ${pairs === 1 ? 'it' : 'them'}. Please check the pairing.`)
  if (droppedOdia) warnings.push(`English-only mode: ${droppedOdia} Odia ${droppedOdia === 1 ? 'passage was' : 'passages were'} left out.`)
  const chk = validateLessonJson(json)
  if (!chk.ok) warnings.push(`The generated JSON has a problem: ${chk.errors[0]?.message}`)

  return {
    ok: chk.ok, title, json, exercises,
    stats: { words: words(src), sections: sec.length, codeBlocks: facts.codes.length, definitions: definitions.length, exercises: exercises.length, odiaPairs: pairs },
    warnings,
  }
}
const emptyStats = () => ({ words: 0, sections: 0, codeBlocks: 0, definitions: 0, exercises: 0, odiaPairs: 0 })

/* ------------------------------------------------------------------ 8 · working with the stored JSON */
function parse(jsonText) { try { const d = JSON.parse(jsonText || ''); return d && typeof d === 'object' && !Array.isArray(d) ? d : null } catch { return null } }

export const exercisesOf = (jsonText) => { const d = parse(jsonText); return Array.isArray(d?.exercises) ? d.exercises.map(normalizeExercise) : [] }
export function withExercises(jsonText, list) {
  const d = parse(jsonText); if (!d) return jsonText
  d.exercises = (Array.isArray(list) ? list : []).map(normalizeExercise)
  return JSON.stringify(d, null, 2)
}
/** The notes alone (what a "JSON Content" block stores). */
export function notesOnly(jsonText) {
  const d = parse(jsonText); if (!d) return jsonText
  delete d.exercises
  return JSON.stringify(d, null, 2)
}
export const titleOf = (jsonText) => String(parse(jsonText)?.title || '')

/* ------------------------------------------------------------------ 9 · optional AI helper (copy / paste — nothing is sent anywhere) */
export function buildAiPrompt(jsonText, { mode = 'bilingual' } = {}) {
  const bil = mode !== 'english'
  return [
    'You are helping an Odia-medium teacher prepare lesson notes for the RK Study Zone app.',
    'Below is a JSON document. Return the SAME JSON, as ONE valid JSON object, and nothing else (no explanation, no markdown).',
    '',
    'Rules:',
    '1. Do not change "id", "type", "theme", "label", "options", "correctIndex" or the order / number of sections and questions.',
    '2. Keep every English text, technical term, code sample (```fenced blocks```) and `inline code` EXACTLY as it is.',
    bil
      ? '3. Fill every EMPTY field whose name starts with "odia" (odiaHeading, odiaSubHeading, odiaText, odiaExplain, odiaNote, odiaQuestion, odiaExplanation) with a clear, simple Odia (ଓଡ଼ିଆ) explanation of the English text next to it. Keep English technical terms in English script inside the Odia sentence, e.g. "ଏଠାରେ variable ର ମୂଲ୍ୟ ବଦଳାଯାଏ।". Never translate code.'
      : '3. Leave every "odia…" field empty.',
    '4. If an "odia…" field already has text, keep it.',
    '5. The document may contain an "exercises" array. Improve nothing in it except the Odia fields.',
    '',
    'JSON:',
    jsonText,
  ].join('\n')
}

/** The reply of an AI (or hand-edited JSON, with or without ```json fences) → { ok, json } | { ok:false, error }. Only JSON that passes the lesson validator is accepted. */
export function applyAiReply(reply, currentJson) {
  // first "{" … last "}" — works with or without a ```json wrapper (the JSON itself contains ``` code fences inside its strings, so fences cannot be used to cut it out)
  let t = String(reply || '').trim()
  const a = t.indexOf('{'); const b = t.lastIndexOf('}')
  if (a < 0 || b <= a) return { ok: false, error: 'No JSON found in the reply. Paste the full reply, starting with { and ending with }.' }
  t = t.slice(a, b + 1)
  const v = validateLessonJson(t)
  if (!v.ok) return { ok: false, error: `The reply is not valid lesson JSON: ${v.errors[0]?.message || 'unknown error'}` }
  const next = parse(t)
  const cur = parse(currentJson)
  if (cur && Array.isArray(cur.sections) && Array.isArray(next.sections) && next.sections.length < cur.sections.length) return { ok: false, error: 'The reply has fewer sections than your notes, so it was not applied. Ask the AI to return every section.' }
  if (cur && Array.isArray(cur.exercises) && !Array.isArray(next.exercises)) next.exercises = cur.exercises // a reply without exercises keeps yours
  return { ok: true, json: JSON.stringify(next, null, 2) }
}
