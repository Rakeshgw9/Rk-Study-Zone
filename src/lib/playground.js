/* Code Playground block ("playground") — pure helpers (no React, no DOM), so they can be unit-tested in plain Node.
 *
 * Stored shape (block.data, same nesting as every other block type):
 *   { title, preset, notes, html, css, js, solutionJs, packages, showConsole }
 *   preset: 'web' (HTML/CSS/JS) | 'console' (JavaScript Console) | 'react' (React JSX; the JSX lives in `js`)
 * Every field is a plain string / boolean / array of plain objects, so the block is already Firestore-safe (see firestoreSafe.js). */
import { PACKAGE_PRESETS, validatePackageUrl } from './packages'
import { richToText } from './richText'

export const PLAYGROUND_PRESETS = [
  { value: 'web', label: 'HTML / CSS / JS', tabs: ['html', 'css', 'js'], jsLabel: 'JS' },
  { value: 'console', label: 'JavaScript Console', tabs: ['js'], jsLabel: 'JS' },
  { value: 'react', label: 'React JSX', tabs: ['html', 'css', 'js'], jsLabel: 'JSX' },
]
export const PRESET_VALUES = PLAYGROUND_PRESETS.map((p) => p.value)
export const presetInfo = (preset) => PLAYGROUND_PRESETS.find((p) => p.value === preset) || PLAYGROUND_PRESETS[0]

/** Ids (from PACKAGE_PRESETS) that React JSX needs. Order matters: React → ReactDOM → Babel. */
export const REACT_PACKAGE_IDS = ['react-umd', 'react-dom-umd', 'babel-standalone']
export const reactPackages = () => REACT_PACKAGE_IDS.map((id) => PACKAGE_PRESETS.find((p) => p.id === id)).filter(Boolean).map((p) => ({ ...p }))

export const MAX_CONSOLE_ENTRIES = 200
export const MAX_CODE_CHARS = 200000 // per field — keeps one block far below a Firestore document

/* ---- starter code for each preset (what a brand-new block contains) ---- */
export const PRESET_SAMPLES = {
  web: {
    html: '<h1 id="title">Hello, learner!</h1>\n<button id="btn">Click me</button>\n<p id="out"></p>',
    css: 'body { font-family: Inter, sans-serif; padding: 16px; }\nbutton { padding: 8px 16px; border: 0; border-radius: 8px; background: #2563eb; color: #fff; cursor: pointer; }',
    js: "document.getElementById('btn').addEventListener('click', () => {\n  document.getElementById('out').textContent = 'You clicked the button!'\n  console.log('Button clicked')\n})",
  },
  console: {
    html: '',
    css: '',
    js: "const name = 'RK Study Zone'\nconsole.log('Hello from', name)\n\nconst squares = [1, 2, 3, 4].map((n) => n * n)\nconsole.log('Squares:', squares)",
  },
  react: {
    html: '<div id="root"></div>',
    css: 'body { font-family: Inter, sans-serif; padding: 16px; }\nbutton { padding: 8px 16px; border: 0; border-radius: 8px; background: #2563eb; color: #fff; cursor: pointer; }',
    js: "const { useState } = React\n\nfunction Counter() {\n  const [count, setCount] = useState(0)\n  return <button onClick={() => setCount(count + 1)}>Clicked {count} times</button>\n}\n\nReactDOM.createRoot(document.getElementById('root')).render(<Counter />)",
  },
}

export const PLAYGROUND_DEFAULTS = {
  title: 'Code Playground',
  preset: 'web',
  notes: '',
  html: PRESET_SAMPLES.web.html,
  css: PRESET_SAMPLES.web.css,
  js: PRESET_SAMPLES.web.js,
  solutionJs: '',
  packages: [],
  showConsole: true,
}

/** Factory used by newBlock('playground'): a fresh data object (never shared between blocks). */
export const defaultPlaygroundData = (preset = 'web') => {
  const p = PRESET_VALUES.includes(preset) ? preset : 'web'
  return { ...PLAYGROUND_DEFAULTS, preset: p, ...PRESET_SAMPLES[p], packages: [] }
}

const str = (v, d = '') => (typeof v === 'string' ? v.slice(0, MAX_CODE_CHARS) : d)

/** Valid packages only (https, css|js); anything malformed in older / hand-edited data is dropped instead of crashing the editor. */
export function cleanPackages(list) {
  const seen = new Set()
  return (Array.isArray(list) ? list : []).filter((p) => p && typeof p === 'object' && (p.type === 'css' || p.type === 'js') && typeof p.url === 'string' && !validatePackageUrl(p.url) && !seen.has(p.url) && seen.add(p.url))
    .map((p) => ({ ...p, name: String(p.name || p.url.split('/').pop() || 'Package') }))
}

/** Fill in anything missing so every consumer (editor, student player, PDF) can read the fields without guards. */
export function normalizePlayground(data) {
  const d = data && typeof data === 'object' ? data : {}
  const preset = PRESET_VALUES.includes(d.preset) ? d.preset : 'web'
  return {
    ...d,
    title: str(d.title, PLAYGROUND_DEFAULTS.title),
    preset,
    notes: str(d.notes),
    html: str(d.html),
    css: str(d.css),
    js: str(d.js),
    solutionJs: str(d.solutionJs),
    packages: cleanPackages(d.packages),
    showConsole: d.showConsole === undefined ? true : !!d.showConsole,
  }
}

/** Packages that actually load in the sandbox: the teacher's list, plus React/ReactDOM/Babel automatically for the React preset. */
export function effectivePackages(data) {
  const d = normalizePlayground(data)
  const all = d.preset === 'react' ? [...reactPackages(), ...d.packages] : d.packages
  const seen = new Set()
  return all.filter((p) => !seen.has(p.url) && seen.add(p.url))
}

const escScript = (code) => String(code).replace(/<\/script/gi, '<\\/script')

/**
 * Props for <SandboxFrame/> (same contract as blockRender.frameProps).
 * `code` overrides the stored starter code — the student player passes the learner's own { html, css, js }.
 * React JSX is compiled in the browser by Babel Standalone: the code goes into a `type="text/babel"` script (it runs once the
 * React / ReactDOM / Babel scripts, which frameDoc loads right after the markup, are ready). Errors and console output reach the parent as usual.
 */
export function playgroundFrameProps(data, code = {}) {
  const d = normalizePlayground(data)
  const html = typeof code.html === 'string' ? code.html : d.html
  const css = typeof code.css === 'string' ? code.css : d.css
  const js = typeof code.js === 'string' ? code.js : d.js
  const packages = effectivePackages(d)
  if (d.preset === 'react') {
    const root = html.trim() ? html : '<div id="root"></div>'
    return { html: `${root}\n<script type="text/babel" data-presets="react">\n${escScript(js)}\n</script>`, css, js: '', packages, padding: 0 }
  }
  if (d.preset === 'console') return { html: '', css: '', js, packages, padding: 0 }
  return { html, css, js, packages, padding: 0 }
}

/** Append one console entry (newest last), keeping the list bounded. Pure → returns a new array. */
export function pushConsole(list, entry, max = MAX_CONSOLE_ENTRIES) {
  const level = ['log', 'info', 'warn', 'error', 'debug'].includes(entry?.level) ? entry.level : 'log'
  const next = [...(list || []), { id: (list?.length ? list[list.length - 1].id : 0) + 1, level, text: String(entry?.text ?? '') }]
  return next.length > max ? next.slice(next.length - max) : next
}

/** Cheap change signature of the runnable code (used to clear the console when the code changes). */
export const codeSignature = (data, code = {}) => {
  const d = normalizePlayground(data)
  return [d.preset, code.html ?? d.html, code.css ?? d.css, code.js ?? d.js, JSON.stringify(d.packages.map((p) => p.url))].join('\u0001')
}

/** Plain-text pieces for the PDF export and any other text-only consumer. */
export function playgroundText(data) {
  const d = normalizePlayground(data)
  return { title: d.title.trim(), notes: richToText(d.notes), preset: presetInfo(d.preset).label, html: d.html, css: d.css, js: d.js, jsLabel: presetInfo(d.preset).jsLabel }
}
