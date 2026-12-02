# Change 14 — Phase 2 (student Code Playground · paper-style code · PDF / Text to JSON)

Strictly additive. The 12 existing blocks, routes, Firestore rules / schemas, `jsonLesson.js`, `JsonStudioCanvas.jsx` and `pageOcr.js` are unchanged in behaviour.

## A · Student Code Playground
| File | Change |
|---|---|
| `src/components/student/CodePlaygroundPlayer.jsx` | **new** — editable HTML/CSS/JS(X) tabs, **Run**, **Reset** (confirm), **Show Solution** (only if the teacher wrote one; "Use in my editor"), sandboxed output + console, private **My notes** |
| `src/lib/playgroundStore.js` | **new** (pure) — save / restore rules, newest copy wins, size cap, studentData helpers |
| `src/pages/LessonPage.jsx` | renders `playground` via the player; `onPlaygroundSync` writes `studentData.playground[blockId]` |
| `src/styles/phase2.css` | **new** — `.cpp-*` student styles (+ `.p2j-*`), imported in `main.jsx` |

Saving: localStorage (`rk_pg_<uid>_<portal>_<block>`, 400 ms debounce, always) + optional studentData sync (2.5 s debounce, only if the copy is ≤ 90 000 chars). The newer copy wins when the lesson opens. Teacher **draft preview never reads or writes** saved work. The existing `studentData` Firestore rule already lets a student write their own document, so **no rules change**.

## B · Paper-style code
`richText.js` (language-* class allowed on pre/code only; fenced ``` and `inline code`; `detectCodeLang`; `codeCards`), `codeCopy.js` (one delegated Copy handler, "Copied!"), `RichText.jsx` (read-only views use code cards), `StudioView.jsx`, `jsonStudio.fmt()` (code is parked: no `**`/`==` processing, real newlines), `cms.css` (card, header bar, language badge, Copy, inline pill, theme-agnostic), `pdfExport.js` (code wraps and breaks across pages, no clipping).
Behaviour note: plain-text notes containing backticks now render `inline code` / fenced blocks (text without backticks renders exactly as before).

## C · 13th block — PDF / Text to JSON (`pdfToJson`)
`smartNotesConverter.js` (pure), `PdfToJsonBlockEditor.jsx`, `ExercisePractice.jsx`, registrations in `content.js`, `blockLabel.js`, `blockRender.js`, `AddBlockModal.jsx`, `BuilderPage.jsx`, `Workspace.jsx`, `LessonPage.jsx`, `pdfExport.js`.
Data: `block.data = { title, sourceText, sourceName, options:{mode,includeCode,autoExercise,maxQuestions}, json, generatedAt }`; `json` is a JSON Studio lesson plus an `exercises` array (`question, options, correctIndex, explanation, odiaExplanation`).

**The converter does not translate.** It pairs Odia text that already exists in the notes with the English before it; otherwise Odia fields stay empty. The *AI helper* tab gives a copy-paste prompt (English terms and code stay untouched) and validates the reply before applying it.

## Tests
`tests/phase2NotesAndJson.test.mjs` (33 tests, added to `npm test`). One Phase 1 assertion changed: the Add Block modal now has 13 cards instead of 12.
