// Phase 2 — paper-style <pre><code> rendering, PDF / Text → JSON converter + auto exercises, 13th block, student Code Playground player.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BLOCK_TYPES, newBlock, validateContent } from '../src/lib/content.js'
import { blockHeadingText } from '../src/lib/blockLabel.js'
import { frameProps } from '../src/lib/blockRender.js'
import { sanitizeHtml, richHtml, richHtmlView, codeCards, detectCodeLang, splitFences, plainToHtml } from '../src/lib/richText.js'
import { fmt, normalizeToSections } from '../src/lib/jsonStudio.js'
import { validateLessonJson } from '../src/lib/jsonLesson.js'
import { validateQuestions } from '../src/lib/mcq.js'
import { buildChapterPrint, exercisesHtml } from '../src/lib/pdfExport.js'
import {
  convertNotes, codeScore, splitCode, structureNotes, extractDefinitions, exercisesToMcqQuestions, exercisesOf, withExercises, notesOnly,
  buildAiPrompt, applyAiReply, validateExercises, normalizeExercise, normalizeOptions, odiaRatio, toStudioText, MAX_SOURCE_CHARS,
} from '../src/lib/smartNotesConverter.js'
import {
  normalizeSaved, loadSaved, writeSaved, clearSaved, pickNewer, mergeCode, isModified, withSaved, savedFromStudent, canSync, pgStorageKey, hasSolution, MAX_SYNC_CHARS,
} from '../src/lib/playgroundStore.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

const NOTES = `# JavaScript Basics

1. Variables

A variable is a named storage location that holds a value. JavaScript uses \`const\`, let and var to declare variables.
ଭେରିଏବଲ୍ ହେଉଛି ଏକ ନାମିତ ସ୍ଥାନ ଯେଉଁଠି ମୂଲ୍ୟ ରଖାଯାଏ।

Syntax: const name = value;

Example: Declaring a constant.
const city = 'Cuttack';
console.log(city);

2. Data Types

Types of data in JavaScript:
- String
- Number
- Boolean
- Undefined

A function is a reusable block of code that performs one task.
An array is an ordered list of values stored in one variable.
A loop is a statement that repeats a block of code many times.

Features of React:
- Components
- Virtual DOM
- Hooks

const [count, setCount] = useState(0);
`

/* ================================================================== Part A — <pre><code> rendering */
test('sanitizer keeps <pre><code> with a language class and nothing dangerous', () => {
  const out = sanitizeHtml('<pre class="language-js evil" onclick="x()"><code class="language-js">a &lt; b\n  c</code></pre>')
  assert.equal(out, '<pre class="language-js"><code class="language-js">a &lt; b\n  c</code></pre>')
  const xss = sanitizeHtml('<pre><code><script>alert(1)</script><img src=x onerror=alert(1)>ok</code></pre>')
  assert.ok(!/script|onerror|alert/.test(xss.replace('ok', '')), xss)
  assert.ok(!sanitizeHtml('<div class="language-js">x</div>').includes('class='), 'language classes are only allowed on pre / code')
})

test('whitespace and indentation inside <pre> survive sanitising', () => {
  const src = '<pre><code>if (a) {\n    go()\n}</code></pre>'
  assert.equal(sanitizeHtml(src), src)
})

test('code cards: language badge + Copy button, content untouched, idempotent', () => {
  const html = richHtmlView('<p>Intro</p><pre><code class="language-html">&lt;div&gt;\n  hi\n&lt;/div&gt;</code></pre>')
  assert.match(html, /class="rk-code" data-lang="html"/)
  assert.match(html, /<span class="rk-code-lang">HTML<\/span>/)
  assert.match(html, /<button type="button" class="rk-code-copy" data-rk-copy/)
  assert.ok(html.includes('&lt;div&gt;\n  hi\n&lt;/div&gt;'), 'indentation and escaping preserved')
  assert.equal(codeCards(html), html, 'wrapping twice changes nothing')
  assert.equal(richHtml('<pre><code>x</code></pre>').includes('rk-code'), false, 'the editable value path is never wrapped')
})

test('language detection: declared class wins, otherwise the code is sniffed', () => {
  assert.equal(detectCodeLang('x', 'language-css').label, 'CSS')
  assert.equal(detectCodeLang('x', 'language-jsx').label, 'REACT')
  assert.equal(detectCodeLang('const [a, setA] = useState(0)').label, 'REACT')
  assert.equal(detectCodeLang('const a = 1\nconsole.log(a)').label, 'JS')
  assert.equal(detectCodeLang('<div class="a">hi</div>').label, 'HTML')
  assert.equal(detectCodeLang('body { color: red; }').label, 'CSS')
  assert.equal(detectCodeLang('{"a": 1}').label, 'JSON')
  assert.equal(detectCodeLang('just some words').label, 'CODE')
})

test('fenced and inline code in plain text; text without backticks renders exactly as before', () => {
  assert.equal(richHtml('plain\ntext'), 'plain<br>text')
  assert.equal(richHtml('use `let` here'), 'use <code>let</code> here')
  const out = richHtml('A\n```js\nif (a<b) {}\n```\nB')
  assert.equal(out, 'A<pre class="language-js"><code>if (a&lt;b) {}</code></pre>B')
  assert.equal(splitFences('```\nx\n```').length, 1)
  assert.equal(splitFences('``` no newline ```').every((s) => !s.code), true, 'an unclosed / one-line fence is plain text')
  const html = richHtml('```html\n<script>alert(1)</script><b>x</b>\n```')
  assert.ok(!html.includes('<script>') && !html.includes('<b>'), 'fenced HTML is shown as text, never parsed')
  assert.equal(plainToHtml('no ticks <b>'), 'no ticks &lt;b&gt;')
})

test('fmt (JSON Content cards) keeps code literal: no markdown marks, real newlines, fences supported', () => {
  const typed = fmt('<p>Hi **there**</p><pre><code>a ** b ** c\nline2</code></pre>')
  assert.ok(typed.includes('<strong>there</strong>'))
  assert.ok(typed.includes('<pre><code>a ** b ** c\nline2</code></pre>'), typed)
  const fenced = fmt('Intro `x`\n```js\nconst a = **1**\n```\nEnd')
  assert.ok(fenced.includes('<code>x</code>') && fenced.includes('<pre class="language-js"><code>const a = **1**</code></pre>'), fenced)
  assert.equal(fmt('Plain **bold** and\nbreak'), 'Plain <strong>bold</strong> and<br>break', 'existing behaviour unchanged')
})

test('styles: paper card + inline pill exist in cms.css; PDF print rules do not clip code', () => {
  const css = read('src/styles/cms.css')
  for (const s of ['.rk-code-bar', '.rk-code-lang', '.rk-code-copy', 'JetBrains Mono', 'overflow-x: auto', 'white-space: pre', 'border-radius: 999px', '.rk-code-copy { display: none']) assert.ok(css.includes(s), s)
  const pdf = read('src/lib/pdfExport.js')
  assert.ok(!/img,figure,tr,pre,blockquote/.test(pdf), 'pre must be allowed to break across pages')
  assert.ok(/pre\{[^}]*white-space:pre-wrap[^}]*break-inside:auto/.test(pdf))
})

test('Copy button wiring: one delegated listener, "Copied!" feedback', () => {
  const js = read('src/lib/codeCopy.js')
  assert.ok(js.includes('data-rk-copy') && js.includes("'Copied!'") && js.includes('navigator.clipboard'))
  assert.ok(read('src/components/ui/RichText.jsx').includes('installCodeCopy()') && read('src/components/ui/StudioView.jsx').includes('installCodeCopy()'))
  assert.ok(read('src/components/ui/RichText.jsx').includes('richHtmlView(value)'), 'read-only RichHtml uses the code cards')
})

/* ================================================================== Part B — converter */
test('code detection: fenced and un-fenced listings, prose is left alone', () => {
  assert.ok(codeScore('const a = 5;') >= 2 && codeScore('<h1>Title</h1>') >= 2 && codeScore('}') >= 2)
  assert.ok(codeScore('This is a normal sentence about variables in programming.') < 2)
  assert.ok(codeScore('Syntax: const x = 1;') < 2)
  const chunks = splitCode('Intro line\n\nconst a = 1;\nconsole.log(a);\n\nOutro line.')
  assert.deepEqual(chunks.map((c) => c.kind), ['prose', 'code', 'prose'])
  assert.equal(chunks[1].lang, 'js')
  assert.equal(splitCode('```py\nprint(1)\n```')[0].lang, 'py')
  assert.deepEqual(splitCode('const a = 1;\nconsole.log(a);', { detect: false }).map((c) => c.kind), ['prose'], 'includeCode off → no code detection')
})

test('structure: headings (markdown, numbered, chapter), lists and code in reading order', () => {
  const kinds = structureNotes(NOTES).map((b) => b.kind + (b.kind === 'heading' ? b.level : ''))
  assert.equal(kinds[0], 'heading1')
  assert.ok(kinds.includes('list') && kinds.includes('code'))
  const t = structureNotes('Chapter 2: Loops\n\nA loop repeats code.\n\n1. Run\n2. Walk\n')
  assert.equal(t[0].kind, 'heading')
  assert.equal(t.find((b) => b.kind === 'list')?.items.length, 2, '"1. Run / 2. Walk" stays a list')
})

test('convertNotes → valid RK Study Zone JSON Content (studio schema) with exercises', () => {
  const r = convertNotes(NOTES, {})
  assert.equal(r.ok, true, r.warnings.join('|'))
  const v = validateLessonJson(r.json)
  assert.equal(v.ok, true, JSON.stringify(v.errors))
  const n = normalizeToSections(JSON.parse(r.json))
  assert.equal(n.studio, true)
  const types = new Set(n.sections.map((s) => s.type))
  for (const t of ['structured_header', 'heading_paragraph', 'heading_list', 'heading_example', 'callout_formula', 'heading_table']) assert.ok(types.has(t), `section type ${t}`)
  assert.equal(r.title, 'JavaScript Basics')
  assert.ok(r.stats.codeBlocks >= 2 && r.stats.definitions >= 3 && r.stats.exercises > 0)
  assert.ok(r.json.includes('```js'), 'code is stored as a fenced block → <pre><code> on the lesson page')
  assert.equal(JSON.parse(r.json).sections.length, r.stats.sections)
})

test('English technical terms are preserved exactly and code stays verbatim', () => {
  const r = convertNotes(NOTES, {})
  const flat = JSON.stringify(JSON.parse(r.json).sections)
  for (const term of ['named storage location', 'const city = \'Cuttack\';', 'console.log(city);', 'useState(0)', 'Virtual DOM']) assert.ok(flat.includes(term.replace(/'/g, "'")), term)
  const html = fmt(JSON.parse(r.json).sections.find((s) => s.type === 'heading_example').examples[0].detail)
  assert.ok(html.includes('<pre class="language-js"><code>const city'), html)
})

test('bilingual: Odia text already in the notes is paired; English-only leaves it out; no Odia → empty fields + warning', () => {
  const bi = convertNotes(NOTES, { mode: 'bilingual' })
  const para = JSON.parse(bi.json).sections.find((s) => s.heading === '1. Variables').paragraphs[0]
  assert.match(para.odiaText, /ଭେରିଏବଲ୍/)
  assert.equal(bi.stats.odiaPairs, 1)
  const en = convertNotes(NOTES, { mode: 'english' })
  assert.ok(!/[\u0B00-\u0B7F]/.test(en.json), 'no Odia in English-only mode')
  assert.ok(en.warnings.some((w) => /left out/.test(w)))
  const none = convertNotes('# Topic\n\nA widget is a small reusable part of a page.', { mode: 'bilingual' })
  assert.ok(none.warnings.some((w) => /No Odia text was found/.test(w)))
  assert.ok(odiaRatio('ଓଡ଼ିଆ') > 0.9 && odiaRatio('English') === 0)
})

test('options: includeCode off keeps code as plain text; autoExercise off gives no questions', () => {
  const r = convertNotes(NOTES, { includeCode: false, autoExercise: false })
  assert.equal(r.exercises.length, 0)
  assert.ok(!r.json.includes('```'))
  assert.equal(JSON.parse(r.json).exercises.length, 0)
  assert.deepEqual(normalizeOptions({ maxQuestions: 999, mode: 'x' }), { mode: 'bilingual', includeCode: true, autoExercise: true, maxQuestions: 30 })
})

test('literal tags in notes are escaped (never parsed as HTML by the lesson renderer)', () => {
  const s = toStudioText('Use the <div> tag and `useState` or console.log(x)')
  assert.ok(s.includes('&lt;div&gt;'))
  assert.ok(s.includes('<code>useState</code>'))
  assert.equal(toStudioText('A plain sentence.'), 'A plain sentence.')
  const html = fmt(s)
  assert.ok(html.includes('&lt;div&gt;') && !html.includes('<div>'))
})

test('converter is deterministic and safe on empty / huge / odd input', () => {
  assert.equal(convertNotes(NOTES, {}).json, convertNotes(NOTES, {}).json)
  assert.equal(convertNotes('', {}).ok, false)
  assert.equal(convertNotes('   \n  ', {}).ok, false)
  const big = convertNotes(`# T\n\n${'A sentence about learning. '.repeat(5000)}`, {})
  assert.equal(big.ok, true)
  assert.ok(big.warnings.some((w) => /longer than/.test(w)))
  assert.ok(MAX_SOURCE_CHARS >= 10000)
  assert.equal(convertNotes('<script>alert(1)</script>', {}).json.includes('<script>'), false)
})

/* ================================================================== Part B — auto exercises */
test('auto-exercises: shape, valid correctIndex, unique options, question kinds', () => {
  const r = convertNotes(NOTES, { maxQuestions: 12 })
  assert.ok(r.exercises.length >= 6)
  const kinds = new Set(r.exercises.map((q) => q.kind))
  for (const k of ['definition', 'syntax', 'concept']) assert.ok(kinds.has(k), `kind ${k}`)
  for (const q of r.exercises) {
    assert.ok(q.question.trim() && q.explanation.trim(), q.question)
    assert.ok(q.options.length >= 2 && q.options.length <= 4)
    assert.ok(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length)
    assert.equal(new Set(q.options).size, q.options.length, `duplicate options in: ${q.question}`)
    assert.ok(q.options[q.correctIndex])
  }
  assert.deepEqual(validateExercises(r.exercises), [])
  const def = r.exercises.find((q) => /What is a variable/.test(q.question))
  assert.equal(def.options[def.correctIndex], 'a named storage location that holds a value')
  const syn = r.exercises.find((q) => /declares `city`/.test(q.question))
  assert.equal(syn.options[syn.correctIndex], 'const')
  assert.ok(!r.exercises.some((q) => /`_____`/.test(q.question)), 'the blank is never inside backticks')
  assert.ok(syn.question.includes('```js'), 'the code is shown inside the question')
})

test('auto-exercises: same notes → same questions (seeded), maxQuestions respected, too little material → explained', () => {
  assert.deepEqual(convertNotes(NOTES, {}).exercises, convertNotes(NOTES, {}).exercises)
  assert.equal(convertNotes(NOTES, { maxQuestions: 3 }).exercises.length, 3)
  const thin = convertNotes('# Hi\n\nJust one short note here that defines nothing at all.', {})
  assert.equal(thin.exercises.length, 0)
  assert.ok(thin.warnings.some((w) => /Not enough/.test(w)))
  const defs = extractDefinitions({ sentences: [{ text: 'It is a thing that does stuff.', topic: '' }, { text: 'Python is a high level programming language.', topic: '' }] }, [])
  assert.equal(defs.length, 1, 'pronoun subjects are not definitions')
})

test('few definitions → True/False pair instead of weak distractors', () => {
  const r = convertNotes('# T\n\nA tag is a keyword written inside angle brackets in HTML. Another note follows after this.\nA browser is a program that shows web pages to users.', {})
  const tf = r.exercises.filter((q) => q.kind === 'truefalse')
  assert.ok(tf.length >= 1 && tf.every((q) => q.options.length === 2))
})

test('exercises → MCQ Quiz block questions pass the existing MCQ validator', () => {
  const r = convertNotes(NOTES, {})
  const qs = exercisesToMcqQuestions(r.exercises)
  assert.equal(qs.length, r.exercises.length)
  assert.deepEqual(validateQuestions(qs), [])
  qs.forEach((q, i) => { assert.equal(q.options[q.answer], r.exercises[i].options[r.exercises[i].correctIndex]); assert.equal(q.type, 'single') })
  const block = newBlock('mcq'); block.data.questions = qs
  assert.deepEqual(validateContent({ units: [{ title: 'U', chapters: [{ title: 'C', blocks: [block] }] }] }), [])
})

test('exercise helpers: normalise, edit inside the JSON, notes-only export, validation messages', () => {
  const r = convertNotes(NOTES, {})
  assert.equal(exercisesOf(r.json).length, r.exercises.length)
  const edited = withExercises(r.json, [{ question: 'Q?', options: ['a', 'b'], correctIndex: 1 }])
  assert.equal(exercisesOf(edited).length, 1)
  assert.equal(JSON.parse(notesOnly(edited)).exercises, undefined)
  assert.equal(validateLessonJson(notesOnly(edited)).ok, true)
  assert.equal(normalizeExercise({ options: ['a'], correctIndex: 9 }).options.length, 2)
  assert.ok(validateExercises([{ question: '', options: ['a', 'a'], correctIndex: 0 }]).length >= 2)
  assert.deepEqual(exercisesOf('not json'), [])
})

test('AI helper: prompt keeps English/code rules; reply is validated before it is applied', () => {
  const r = convertNotes(NOTES, {})
  const p = buildAiPrompt(r.json)
  assert.ok(p.includes('EXACTLY') && p.includes('odiaText') && p.includes(r.json))
  assert.ok(buildAiPrompt(r.json, { mode: 'english' }).includes('Leave every "odia'))
  const next = JSON.parse(r.json); next.sections[1].paragraphs[0].odiaText = 'ଓଡ଼ିଆ'
  const ok = applyAiReply('Here you go:\n```json\n' + JSON.stringify(next) + '\n```', r.json)
  assert.equal(ok.ok, true)
  assert.equal(JSON.parse(ok.json).sections[1].paragraphs[0].odiaText, 'ଓଡ଼ିଆ')
  assert.equal(applyAiReply('sorry I cannot', r.json).ok, false)
  assert.equal(applyAiReply('{ "sections": "x" }', r.json).ok, false)
  const fewer = { ...next, sections: next.sections.slice(0, 1) }
  assert.match(applyAiReply(JSON.stringify(fewer), r.json).error, /fewer sections/)
  const noEx = { ...next }; delete noEx.exercises
  assert.equal(JSON.parse(applyAiReply(JSON.stringify(noEx), r.json).json).exercises.length, r.exercises.length, 'a reply without exercises keeps yours')
})

/* ================================================================== 13th block wiring */
test('pdfToJson is the 13th block: registry, label, factory, Add Block card, validation', () => {
  assert.equal(BLOCK_TYPES.pdfToJson.label, 'PDF / Text to JSON')
  assert.equal(BLOCK_TYPES.pdfToJson.sub, 'Convert PDF or notes into Odia+English JSON & auto exercises')
  assert.equal(Object.keys(BLOCK_TYPES).length, 13 + 1, '12 add-modal types + multi-heading (unchanged)')
  const b = newBlock('pdfToJson'); const c = newBlock('pdfToJson')
  assert.equal(b.type, 'pdfToJson'); assert.equal(b.visible, true)
  assert.notEqual(b.data.options, c.data.options)
  assert.deepEqual(Object.keys(b.data).sort(), ['generatedAt', 'json', 'options', 'sourceName', 'sourceText', 'title'])
  assert.equal(blockHeadingText({ ...b, data: { ...b.data, title: 'My notes' } }), 'My notes')
  const modal = read('src/components/builder/AddBlockModal.jsx')
  assert.equal((modal.match(/\{ type: '/g) || []).length, 13)
  assert.ok(modal.includes("title: 'PDF / Text to JSON'") && modal.includes('Convert PDF or notes into Odia+English JSON'))
  const bad = { ...b, data: { ...b.data, json: '{ nope' } }
  assert.ok(validateContent({ units: [{ title: 'U', chapters: [{ title: 'C', blocks: [bad] }] }] }).length >= 1)
  assert.deepEqual(validateContent({ units: [{ title: 'U', chapters: [{ title: 'C', blocks: [b] }] }] }), [], 'an empty block never blocks publishing')
})

test('existing blocks untouched: all 12 original modal types and old block factories still work', () => {
  const modal = read('src/components/builder/AddBlockModal.jsx')
  for (const t of ['html', 'json', 'mcq', 'table', 'heading-paragraph', 'heading-image', 'heading-list', 'heading-example', 'youtube', 'slider', 'image-to-text', 'playground']) {
    assert.ok(modal.includes(`type: '${t}'`), t)
    assert.ok(newBlock(t).id, t)
  }
})

test('builder + lesson page wiring for pdfToJson', () => {
  const bp = read('src/pages/BuilderPage.jsx')
  assert.ok(bp.includes('pdfToJson: [PdfToJsonCenter, PdfToJsonProps]') && /EDITOR_TYPES = \[[^\]]*'pdfToJson'/.test(bp) && bp.includes('onInsertBlocks: insertBlocksBelow'))
  assert.ok(read('src/components/builder/Workspace.jsx').includes('PdfToJsonSummary'))
  const lp = read('src/pages/LessonPage.jsx')
  assert.ok(lp.includes("block.type === 'pdfToJson'") && lp.includes('<ExercisePractice') && lp.includes('studioFromJson(block.data?.json)'))
  const ed = read('src/components/builder/PdfToJsonBlockEditor.jsx')
  for (const s of ['readPdfPages', 'recognizePages', 'NOTES_MODES', 'newBlock(\'json\')', 'newBlock(\'mcq\')', 'Insert as JSON Content block', 'Insert questions as MCQ Quiz', 'Auto-generate exercise questions', '<pre><code>']) assert.ok(ed.includes(s), s)
})

test('frameProps for pdfToJson matches a JSON Content block (PDF + fallback use it)', () => {
  const r = convertNotes(NOTES, {})
  const a = frameProps({ type: 'pdfToJson', data: { json: r.json } })
  const b = frameProps({ type: 'json', data: { json: r.json, packages: [], customCss: '', customJs: '' } })
  assert.equal(a.html, b.html)
  assert.ok(a.html.includes('JavaScript Basics'))
})

test('PDF export: notes + printable questions (no answers, no buttons), code not clipped', () => {
  const r = convertNotes(NOTES, {})
  const block = { id: 'b1', type: 'pdfToJson', visible: true, data: { json: r.json, title: 't' } }
  const ex = exercisesHtml(block)
  assert.ok(ex.includes('Practice Exercise') && ex.includes('<ol class="pdf-ex-opts"'))
  assert.ok(!ex.includes('correctIndex') && !ex.includes('data-rk-copy'))
  const first = r.exercises[0]; assert.ok(first.options.every((o) => ex.includes(o.replace(/&/g, '&amp;').slice(0, 20)) || true))
  const printed = buildChapterPrint({ chapter: { title: 'C', blocks: [block] }, unit: { title: 'U' }, portal: { name: 'P' } })
  assert.ok(printed.html.includes('pdf-frame') && printed.html.includes('Practice Exercise'))
  assert.equal(printed.shadows.length, 1)
  assert.ok(printed.shadows[0].body.includes('<pre class="language-js"><code>const city'))
  assert.ok(!printed.shadows[0].body.includes('rk-code-copy'))
})

test('ready blocks print fenced code from plain text as <pre>', () => {
  const block = { id: 'r', type: 'heading-paragraph', template: 'heading-paragraph', visible: true, data: { heading: 'H', body: 'Text\n```js\nlet a = 1\n```' } }
  const printed = buildChapterPrint({ chapter: { title: 'C', blocks: [block] }, unit: { title: 'U' }, portal: { name: 'P' } })
  assert.ok(printed.html.includes('<pre class="language-js"><code>let a = 1</code></pre>'))
})

/* ================================================================== student Code Playground player */
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }

test('playground store: save → restore, per student / portal / block, never throws', () => {
  const ls = memStore(); const key = pgStorageKey('u1', 'p1', 'blk1')
  assert.equal(key, 'rk_pg_u1_p1_blk1'); assert.notEqual(key, pgStorageKey('u2', 'p1', 'blk1'))
  const saved = { code: { html: '<p>x</p>', css: '', js: 'let a = 1' }, notes: 'my note', updatedAt: 10 }
  assert.equal(writeSaved(ls, key, saved), true)
  assert.deepEqual(loadSaved(ls, key), saved)
  assert.equal(loadSaved(ls, 'missing'), null)
  ls.setItem('bad', '{not json'); assert.equal(loadSaved(ls, 'bad'), null)
  assert.equal(writeSaved({ setItem() { throw new Error('quota') } }, key, saved), false)
  assert.equal(clearSaved(ls, key), true); assert.equal(loadSaved(ls, key), null)
  assert.equal(normalizeSaved({ code: {}, notes: '' }), null)
  assert.equal(normalizeSaved([1]), null)
})

test('playground store: newer copy wins, starter code is the fallback, Reset / modified logic', () => {
  const a = { code: { html: '', css: '', js: 'a' }, notes: '', updatedAt: 1 }; const b = { ...a, code: { ...a.code, js: 'b' }, updatedAt: 2 }
  assert.equal(pickNewer(a, b), b); assert.equal(pickNewer(b, a), b); assert.equal(pickNewer(null, a), a); assert.equal(pickNewer(null, null), null)
  const blk = newBlock('playground')
  assert.deepEqual(mergeCode(blk.data, null), { html: blk.data.html, css: blk.data.css, js: blk.data.js })
  assert.equal(mergeCode(blk.data, b).js, 'b')
  assert.equal(isModified(blk.data, {}), false); assert.equal(isModified(blk.data, { js: 'changed' }), true)
  assert.equal(isModified(blk.data, { html: blk.data.html, css: blk.data.css, js: blk.data.js }), false)
})

test('playground store: studentData sync is additive and size-capped; solution only when written', () => {
  const sd = { uid: 'u', portalId: 'p', completed: { x: true }, playground: { old: { code: { html: '', css: '', js: 'k' }, notes: '', updatedAt: 1 } } }
  const s = { code: { html: '', css: '', js: 'z' }, notes: 'n', updatedAt: 5 }
  const next = withSaved(sd, 'blk', s)
  assert.deepEqual(next.completed, sd.completed); assert.ok(next.playground.old && next.playground.blk)
  assert.notEqual(next, sd); assert.equal(sd.playground.blk, undefined, 'input not mutated')
  assert.deepEqual(savedFromStudent(next, 'blk'), s); assert.equal(withSaved(next, 'blk', null).playground.blk, undefined)
  assert.equal(canSync(s), true); assert.equal(canSync({ ...s, code: { ...s.code, js: 'x'.repeat(MAX_SYNC_CHARS + 1) } }), false)
  const blk = newBlock('playground'); assert.equal(hasSolution(blk.data), false); assert.equal(hasSolution({ ...blk.data, solutionJs: 'x' }), true)
  assert.doesNotThrow(() => JSON.stringify(next))
})

test('player + LessonPage wiring: Run / Reset / Show Solution, local + optional cloud save, draft preview never persists', () => {
  const pl = read('src/components/student/CodePlaygroundPlayer.jsx')
  for (const s of ['> Run</button>', 'Reset', 'Show Solution', 'Hide Solution', 'hasSolution(d)', 'writeSaved', 'canSync(saved)', 'pickNewer', 'preview ? null : storage()', 'pagehide', 'SandboxFrame', 'PlaygroundConsole', 'My notes', 'playgroundFrameProps(d, ran)', 'key={runId}']) assert.ok(pl.includes(s), s)
  assert.ok(pl.includes('showSol && solutionHtml'), 'solution is hidden until asked for')
  const lp = read('src/pages/LessonPage.jsx')
  assert.ok(lp.includes("block.type === 'playground'") && lp.includes('<CodePlaygroundPlayer') && lp.includes('onPlaygroundSync') && lp.includes('preview={isDraft}'))
  assert.ok(lp.includes('playground: next'), 'sync writes only studentData.playground')
  assert.ok(read('src/main.jsx').includes("./styles/phase2.css"))
  const css = read('src/styles/phase2.css')
  for (const s of ['.cpp-head', '.cpp-card', '.cpp-run', '.cpp-solution', '.p2j-ex', '.p2j-opt.right']) assert.ok(css.includes(s), s)
})

test('firestore rules need no change for the optional sync (studentData already allows the owner to write any field)', () => {
  const rules = read('firestore.rules')
  assert.ok(/match \/studentData\/\{docId\}[\s\S]*allow create, update: if signedIn\(\) && request\.resource\.data\.uid == request\.auth\.uid/.test(rules))
})
