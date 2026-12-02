// Code Playground block — Phase 1: data model, registries, serialization, frameDoc console capture, publish diff / size meter / PDF.
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { BLOCK_TYPES, newBlock, contentReducer, emptyContent } from '../src/lib/content.js'
import { blockHeading, blockHeadingText, blockTypeLabel, blockBadge } from '../src/lib/blockLabel.js'
import { frameProps } from '../src/lib/blockRender.js'
import { buildFrameDoc } from '../src/lib/frameDoc.js'
import { toFirestoreSafe, fromFirestoreSafe } from '../src/lib/firestoreSafe.js'
import { contentSignature, diffSignatures } from '../src/lib/publishDiff.js'
import { byteLength, sizeMeter } from '../src/lib/sizeMeter.js'
import { buildChapterPrint, playgroundHtml } from '../src/lib/pdfExport.js'
import { PACKAGE_PRESETS } from '../src/lib/packages.js'
import {
  PLAYGROUND_DEFAULTS, PLAYGROUND_PRESETS, MAX_CONSOLE_ENTRIES, defaultPlaygroundData, normalizePlayground,
  effectivePackages, playgroundFrameProps, pushConsole, codeSignature, playgroundText,
} from '../src/lib/playground.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

/* ---------- creation ---------- */
test('playground is registered as a block type and keeps its slot in the Add Block modal (13 cards since Phase 2)', () => {
  assert.equal(BLOCK_TYPES.playground.label, 'Code Playground')
  assert.equal(BLOCK_TYPES.playground.sub, 'Interactive code practice & notes')
  const modal = read('src/components/builder/AddBlockModal.jsx')
  assert.equal((modal.match(/\{ type: '/g) || []).length, 13) // 12 + the Phase 2 "PDF / Text to JSON" card
  assert.ok(modal.includes("type: 'playground'") && modal.includes("title: 'Code Playground'"))
})

test('newBlock("playground") builds the documented shape with independent data', () => {
  const a = newBlock('playground')
  const b = newBlock('playground')
  assert.equal(a.type, 'playground')
  assert.equal(a.template, 'playground')
  assert.equal(a.visible, true)
  assert.match(a.id, /^blk/)
  assert.notEqual(a.id, b.id)
  for (const k of ['title', 'preset', 'notes', 'html', 'css', 'js', 'solutionJs', 'packages', 'showConsole']) assert.ok(k in a.data, `data.${k}`)
  assert.equal(a.data.preset, 'web')
  assert.equal(a.data.showConsole, true)
  assert.deepEqual(a.data.packages, [])
  a.data.packages.push({ id: 'x' })
  assert.deepEqual(b.data.packages, [], 'packages array is not shared between blocks')
  assert.deepEqual(Object.keys(PLAYGROUND_DEFAULTS).sort(), Object.keys(a.data).sort())
})

test('the reducer stores, updates, duplicates and deletes a playground block like any other block', () => {
  let c = { units: [{ id: 'u1', title: 'U', chapters: [{ id: 'c1', title: 'C', blocks: [] }] }] }
  const blk = newBlock('playground')
  c = contentReducer(c, { type: 'addBlock', chapterId: 'c1', block: blk })
  assert.equal(c.units[0].chapters[0].blocks.length, 1)
  c = contentReducer(c, { type: 'updateBlock', blockId: blk.id, block: { ...blk, data: { ...blk.data, js: 'console.log(1)' } } })
  assert.equal(c.units[0].chapters[0].blocks[0].data.js, 'console.log(1)')
  c = contentReducer(c, { type: 'duplicateBlock', blockId: blk.id })
  const [x, y] = c.units[0].chapters[0].blocks
  assert.notEqual(x.id, y.id)
  assert.equal(y.title, 'Code Playground (Copy)')
  c = contentReducer(c, { type: 'deleteBlock', blockId: x.id })
  assert.equal(c.units[0].chapters[0].blocks.length, 1)
})

/* ---------- serialization ---------- */
test('serialization: JSON and Firestore-safe round trips return identical data', () => {
  const b = newBlock('playground')
  b.data.notes = '<p>Use <b>let</b></p>'
  b.data.solutionJs = 'console.log("done")'
  b.data.packages = [{ id: 'bootstrap-css', name: 'Bootstrap 5 CSS', type: 'css', url: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css' }]
  assert.deepEqual(JSON.parse(JSON.stringify(b)), b)
  const safe = toFirestoreSafe(b)
  assert.deepEqual(fromFirestoreSafe(safe), b)
  assert.ok(!JSON.stringify(safe).includes('__rkArray'), 'no nested arrays → nothing was converted')
})

test('normalizePlayground repairs missing / wrong-typed fields and drops invalid packages', () => {
  const d = normalizePlayground({ preset: 'nope', js: 42, packages: [{ type: 'js', url: 'http://insecure.example/x.js' }, { type: 'css', url: 'https://ok.example/a.css' }, null, { type: 'js', url: 'https://ok.example/a.css' }, { type: 'css', url: 'https://ok.example/a.css' }] })
  assert.equal(d.preset, 'web')
  assert.equal(d.js, '')
  assert.equal(d.showConsole, true)
  assert.deepEqual(d.packages.map((p) => p.url), ['https://ok.example/a.css'], 'http, null and duplicate entries removed')
  assert.deepEqual(normalizePlayground(undefined).packages, [])
  assert.equal(normalizePlayground({ showConsole: false }).showConsole, false)
})

/* ---------- running code ---------- */
test('frame props: web / console / react presets', () => {
  const web = playgroundFrameProps({ ...defaultPlaygroundData('web'), html: '<b>x</b>', css: 'b{color:red}', js: 'var a=1' })
  assert.deepEqual([web.html, web.css, web.js], ['<b>x</b>', 'b{color:red}', 'var a=1'])
  const con = playgroundFrameProps(defaultPlaygroundData('console'))
  assert.equal(con.html, '')
  assert.ok(con.js.includes('console.log'))
  const react = playgroundFrameProps(defaultPlaygroundData('react'))
  assert.ok(react.html.includes('<div id="root"></div>'))
  assert.ok(react.html.includes('<script type="text/babel" data-presets="react">'))
  assert.equal(react.js, '', 'JSX is compiled by Babel, never run as plain JS')
  assert.deepEqual(react.packages.map((p) => p.id), ['react-umd', 'react-dom-umd', 'babel-standalone'])
})

test('learner code overrides the starter code; "</script" in code cannot break out of the page', () => {
  const p = playgroundFrameProps(defaultPlaygroundData('web'), { js: 'alert(1)', html: '<i>mine</i>' })
  assert.equal(p.js, 'alert(1)')
  assert.equal(p.html, '<i>mine</i>')
  const r = playgroundFrameProps({ ...defaultPlaygroundData('react'), js: 'const s = "</script><script>evil()</script>"' })
  assert.ok(!/<\/script><script>evil/i.test(r.html))
  const doc = buildFrameDoc({ frameId: 'f', ...playgroundFrameProps({ ...defaultPlaygroundData('web'), js: 'var s="</script><img src=x>"' }) })
  assert.ok(!doc.includes('var s="</script>'))
})

test('react preset adds React / ReactDOM / Babel once, before the teacher\'s own packages', () => {
  const bs = { id: 'bootstrap-css', name: 'Bootstrap 5 CSS', type: 'css', url: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css' }
  const react = PACKAGE_PRESETS.find((p) => p.id === 'react-umd')
  const urls = effectivePackages({ preset: 'react', packages: [bs, { ...react }] }).map((p) => p.url)
  assert.equal(urls.length, 4)
  assert.equal(urls.filter((u) => u === react.url).length, 1)
  assert.equal(effectivePackages({ preset: 'web', packages: [bs] }).length, 1)
  const doc = buildFrameDoc({ frameId: 'f', ...playgroundFrameProps({ ...defaultPlaygroundData('react'), packages: [bs] }) })
  assert.ok(doc.indexOf('react.development.js') < doc.indexOf('react-dom.development.js'))
  assert.ok(doc.indexOf('react-dom.development.js') < doc.indexOf('babel.min.js'))
  assert.ok(doc.includes('bootstrap.min.css'))
})

test('frameDoc console capture: log / warn / error / info reach the parent with their level (executed, not just grepped)', () => {
  const doc = buildFrameDoc({ frameId: 'frame-1', ...playgroundFrameProps({ ...defaultPlaygroundData('console'), js: "console.log('hi', {a: 1}, [2, 3])" }) })
  const script = doc.split('<script>').map((s) => s.split('</script>')[0]).find((s) => s.includes('Console reporting'))
  assert.ok(script, 'console reporter script is present in the iframe document')
  const sent = []
  const noop = () => {}
  const sandbox = { parent: { postMessage: (m) => sent.push(m) }, document: { addEventListener: noop, querySelectorAll: () => [] }, console: { log: noop, info: noop, warn: noop, error: noop, debug: noop }, setTimeout: noop }
  sandbox.window = { addEventListener: noop, onerror: null }
  vm.createContext(sandbox)
  vm.runInContext(script, sandbox)
  vm.runInContext("console.log('hi', {a: 1}, [2, 3]); console.warn('careful'); console.error('boom'); console.info('fyi'); console.log(undefined, null)", sandbox)
  const cons = sent.filter((m) => m.console).map((m) => m.console)
  assert.deepEqual(cons.map((c) => c.level), ['log', 'warn', 'error', 'info', 'log'])
  assert.equal(cons[0].text, 'hi {"a":1} [2,3]')
  assert.equal(cons[4].text, 'undefined null')
  assert.ok(sent.every((m) => m.rkFrame === 'frame-1'), 'every message is tagged with this frame id (SandboxFrame verifies it)')
  sandbox.window.onerror('ReferenceError: x is not defined', 'src', 3)
  assert.ok(sent.at(-1).error.includes('x is not defined'), 'uncaught errors are reported too')
})

test('pushConsole: bounded, ordered, unknown levels become "log"', () => {
  let l = []
  for (let i = 0; i < MAX_CONSOLE_ENTRIES + 25; i++) l = pushConsole(l, { level: 'log', text: String(i) })
  assert.equal(l.length, MAX_CONSOLE_ENTRIES)
  assert.equal(l.at(-1).text, String(MAX_CONSOLE_ENTRIES + 24))
  assert.equal(new Set(l.map((e) => e.id)).size, l.length, 'ids stay unique so React keys are stable')
  assert.equal(pushConsole([], { level: 'weird', text: 'x' })[0].level, 'log')
  const before = []; pushConsole(before, { text: 'a' }); assert.equal(before.length, 0, 'input is not mutated')
})

test('codeSignature changes when runnable code or packages change, not when notes change', () => {
  const d = defaultPlaygroundData('web')
  assert.equal(codeSignature(d), codeSignature({ ...d, notes: 'new notes', title: 'other' }))
  assert.notEqual(codeSignature(d), codeSignature({ ...d, js: 'x' }))
  assert.notEqual(codeSignature(d), codeSignature({ ...d, preset: 'console' }))
  assert.notEqual(codeSignature(d), codeSignature(d, { js: 'learner code' }))
})

/* ---------- labels, publish diff, size meter, PDF ---------- */
test('block label: the exercise title is the heading (like MCQ / Table); a blank title falls back to "Part N"', () => {
  const b = newBlock('playground')
  assert.equal(blockHeadingText(b), 'Code Playground', 'a fresh block shows its default title, as MCQ and Table blocks do')
  b.data.title = 'Build a counter'
  assert.equal(blockHeading(b, 2), 'Build a counter')
  b.data.title = ''
  assert.equal(blockHeading(b, 2), 'Part 3')
  assert.equal(blockTypeLabel('playground'), 'Code Playground')
  assert.equal(blockBadge('playground'), 'CODE')
})

test('publishDiff & sizeMeter handle playground blocks (changed code is detected, size is measured)', () => {
  const b = newBlock('playground')
  const mk = (blk) => ({ units: [{ id: 'u', title: 'U', chapters: [{ id: 'c', title: 'C', blocks: [blk] }] }] })
  const s1 = contentSignature(mk(b))
  assert.equal(s1.u[0].c[0].b[0][2], 'playground')
  assert.equal(diffSignatures(s1, contentSignature(mk(b))).empty, true)
  const d = diffSignatures(s1, contentSignature(mk({ ...b, data: { ...b.data, js: 'console.log(2)' } })))
  assert.equal(d.changes[0].changed, 1)
  assert.ok(byteLength(b) > 100)
  assert.equal(sizeMeter(byteLength(b)).level, 'ok')
})

test('PDF export: title, language, notes and starter code are printed; solution is NOT; code is escaped', () => {
  const b = newBlock('playground')
  b.data.title = 'Counter task'
  b.data.notes = '<p>Read <b>carefully</b></p><script>alert(1)</script>'
  b.data.html = '<script>alert("x")</script><p>hi</p>'
  b.data.solutionJs = 'THE_ANSWER_42'
  const out = playgroundHtml(b)
  assert.ok(out.includes('Counter task') && out.includes('Read') && out.includes('carefully'))
  assert.ok(out.includes('HTML / CSS / JS'))
  assert.ok(out.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'), 'starter code printed as escaped text')
  assert.ok(!/<script/i.test(out), 'no live script in the print page')
  assert.ok(!out.includes('THE_ANSWER_42'))
  const full = buildChapterPrint({ chapter: { title: 'Ch', blocks: [b, { ...newBlock('playground'), visible: false }] }, unit: { title: 'U' }, portal: { name: 'P' } })
  assert.equal((full.html.match(/pdf-playground-block/g) || []).length, 1, 'hidden blocks are skipped as for every block type')
  const con = playgroundHtml({ ...newBlock('playground'), data: defaultPlaygroundData('console') })
  assert.ok(con.includes('JavaScript Console') && con.includes('console.log') && !con.includes('>HTML<'))
  assert.ok(playgroundText({}).title.length > 0, 'empty data does not throw')
})

/* ---------- nothing existing changed ---------- */
test('backward compatibility: existing block types are untouched', () => {
  for (const t of ['html', 'json', 'mcq', 'table', 'youtube', 'slider', 'heading-paragraph', 'heading-image', 'heading-list', 'heading-example', 'multi-heading', 'image-to-text']) {
    assert.ok(BLOCK_TYPES[t], `${t} still registered`)
    const b = newBlock(t)
    assert.equal(b.type, t)
    assert.notEqual(b.type, 'playground')
  }
  assert.equal(newBlock('html').data.js.includes('continueBtn'), true)
  const html = newBlock('html')
  const fp = frameProps(html)
  assert.ok(fp.html && 'css' in fp && 'js' in fp, 'html blocks still render through frameProps')
  assert.equal(frameProps({ type: 'mcq', data: {} }), null)
  assert.equal(frameProps(newBlock('playground')).js.includes('addEventListener'), true)
  assert.deepEqual(emptyContent(), { units: [] })
  assert.equal(PLAYGROUND_PRESETS.length, 3)
})

test('wiring: builder registry, rich-text toolbar for notes, chapter preview, JSX editor mode', () => {
  const b = read('src/pages/BuilderPage.jsx')
  assert.ok(b.includes('playground: [PlaygroundCenter, PlaygroundProps]'))
  assert.ok(/EDITOR_TYPES = \[[^\]]*'playground'/.test(b))
  assert.ok(/'table',\s*\n\s*'playground'/.test(b), 'notes get the formatting toolbar')
  assert.ok(read('src/components/builder/Workspace.jsx').includes("block.type === 'playground'"))
  const ce = read('src/components/ui/CodeEditor.jsx')
  assert.ok(ce.includes('jsx: () => javascript({ jsx: true })'))
  const ed = read('src/components/builder/PlaygroundBlockEditor.jsx')
  for (const needle of ['CodeEditor', 'SandboxFrame', 'PackageManager', 'PlaygroundConsole', 'playgroundFrameProps']) assert.ok(ed.includes(needle), needle)
  assert.ok(read('src/styles/editors.css').includes('.playground-editor'))
})
