# Change 13 — Code Playground block · PHASE 1 of 2 (foundation + builder)

Strictly additive. No existing block type, route, Firestore schema, style rule or test was modified in behaviour.

## What Phase 1 delivers
| Area | File | Change |
|---|---|---|
| Data model, normaliser, frame builder, console helpers, PDF text | `src/lib/playground.js` | **new** (pure, no React/DOM) |
| Block registry | `src/lib/content.js` | `BLOCK_TYPES.playground` + `newBlock('playground')` factory |
| Sidebar / tree labels | `src/lib/blockLabel.js` | `case 'playground'` → exercise title |
| Preview props | `src/lib/blockRender.js` | `frameProps()` returns playground props (CMS preview + PDF reuse it) |
| CDN presets | `src/lib/packages.js` | + React 18, ReactDOM 18, Babel Standalone (appended; nothing reordered) |
| Add Block modal | `src/components/builder/AddBlockModal.jsx` | 12th card "Code Playground" + card art |
| Builder editor | `src/components/builder/PlaygroundBlockEditor.jsx` | **new** — title, preset, rich notes, HTML/CSS/JS(X)/Solution tabs, live preview, console, packages |
| Console panel | `src/components/ui/PlaygroundConsole.jsx` | **new** — collapsible, error/warn counters, Clear (reuses existing `.code-console` styles) |
| JSX highlighting | `src/components/ui/CodeEditor.jsx` | new `lang="jsx"` (JSX syntax; skips the plain-JS `new Function` lint that would flag JSX) |
| Builder wiring | `src/pages/BuilderPage.jsx` | `EDITORS.playground`, `EDITOR_TYPES`, rich-text toolbar enabled for notes |
| Chapter canvas | `src/components/builder/Workspace.jsx` | `PlaygroundSummary` preview card |
| PDF | `src/lib/pdfExport.js` | `playgroundHtml()` — title, language, notes, starter code (escaped). **Solution code is never exported.** |
| Styles | `src/styles/editors.css` | `.playground-editor`, `.pg-*`, modal art (uses existing theme tokens) |
| Tests | `tests/playgroundBlock.test.mjs` (+ added to `npm test`) | 16 tests |

`publishDiff.js` and `sizeMeter.js` needed no change: they hash / measure `block.data` generically, and the tests prove playground blocks are detected as changed and measured.

## Data shape
Stored like every other block — `{ id, type:'playground', template, visible, title, updatedAt, data:{ title, preset, notes, html, css, js, solutionJs, packages, showConsole } }`.
`preset` = `web` | `console` | `react`. For `react` the JSX lives in `data.js`; React/ReactDOM/Babel are added to the sandbox automatically.

## Not in Phase 1 (→ Phase 2)
Student player (`CodePlaygroundPlayer.jsx`), `LessonPage.jsx` rendering, Run / Reset / Show Solution, personal code + notes persistence (localStorage + optional Firestore), student-view styles.
Until Phase 2 is applied, a playground block shows in the student lesson through the generic sandbox fallback (live starter output, no editing).
