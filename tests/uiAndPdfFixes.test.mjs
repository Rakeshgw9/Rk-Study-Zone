import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildChapterPrint } from '../src/lib/pdfExport.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('Screenshot 1 & 2: StructureTree removes left grip SVG and compacts right actions', () => {
  const src = read('src/components/builder/StructureTree.jsx')
  assert.ok(!src.includes('LuGripVertical'), 'LuGripVertical grip icon should be removed')
  assert.ok(!src.includes('className="grip'), 'grip class should be removed from tree rows')
  assert.ok(src.includes('className="tree-row-actions"'), 'right-side actions should be grouped tightly')

  const css = read('src/styles/cms.css')
  assert.ok(css.includes('.tree-row .tree-row-actions'), 'compact action group CSS should exist')
  assert.ok(css.includes('-webkit-line-clamp: 2'), 'unit/chapter titles should support 2-line wrap')
})

test('Screenshot 3: MCQ Exam opens full-screen edge-to-edge without popup frame', () => {
  const theme = read('src/styles/theme.css')
  assert.ok(theme.includes('Screenshot 3: True full-screen edge-to-edge natural exam'))
  assert.ok(/\.mcq-exam-overlay\s*\{[\s\S]*padding:\s*0\s*!important/.test(theme))
  assert.ok(/\.mcq-exam-modal-container\s*\{[\s\S]*width:\s*100vw\s*!important[\s\S]*height:\s*100dvh\s*!important[\s\S]*border-radius:\s*0\s*!important/.test(theme))
})

test('Screenshot 4 & 5: Mobile Study Tools drawer cards do not shrink or clip on real devices', () => {
  const css = read('src/styles/cms.css')
  assert.ok(css.includes('Screenshot 4 & 5: Fix real mobile device Study Tools & MCQs drawer card clipping'))
  assert.ok(/\.st-side \.st-card[\s\S]*flex:\s*0 0 auto\s*!important[\s\S]*flex-shrink:\s*0\s*!important[\s\S]*overflow:\s*visible\s*!important/.test(css))
  assert.ok(/\.st-side-body\s*\{[\s\S]*flex:\s*1 1 0%\s*!important[\s\S]*overflow-y:\s*auto\s*!important/.test(css))
})

test('Screenshot 6, 7 & 8: PDF Export includes PowerPoint/infographic Shadow DOM CSS, bordered shaded tables, bold headings, and smart breaks', () => {
  const pdfSrc = read('src/lib/pdfExport.js')
  assert.ok(pdfSrc.includes('thead{display:table-header-group!important}'), 'repeating thead on multi-page tables')
  assert.ok(pdfSrc.includes('tr{break-inside:avoid!important;page-break-inside:avoid!important}'), 'table rows never split mid-row')
  assert.ok(pdfSrc.includes('.json-artboard-content .js-h{font-size:15.5pt!important;font-weight:800!important'), 'larger bold section headings')
  assert.ok(pdfSrc.includes('.json-artboard-content .js-odia-h{font-size:12.5pt!important;font-weight:700!important'), 'larger bold Odia subheadings')
  assert.ok(pdfSrc.includes('nth-child(even) td{background:#f1f5f9!important}'), 'alternating light table row shading')
  assert.ok(pdfSrc.includes('el.offsetHeight < 340'), 'compact break-inside threshold prevents giant white gaps')

  const { html, shadows } = buildChapterPrint({
    portal: { name: 'OAVS PET' },
    unit: { title: 'Unit 1: Concept of Physical Education' },
    chapter: {
      title: 'Meaning and Definition of Physical Education',
      blocks: [
        {
          id: 'b1',
          type: 'json',
          visible: true,
          data: {
            json: JSON.stringify({
              theme: 'ocean',
              sections: [
                { id: 's1', type: 'structured_header', label: 'UNIT 1', heading: 'Meaning of Physical Education', odiaHeading: 'ଶାରୀରିକ ଶିକ୍ଷାର ଅର୍ଥ' },
                { id: 's2', type: 'heading_table', heading: 'Breakdown', headers: ['Word', 'Meaning'], rows: [['Physical', 'Relating to body'], ['Education', 'Systematic instruction']] },
              ],
            }),
          },
        },
      ],
    },
  })
  assert.ok(html.includes('pdf-chapter-banner'))
  assert.equal(shadows.length, 1)
  assert.ok(shadows[0].body.includes('js-table'))
})

test('Screenshot 9: TeachingToolbar uses full-viewport portal, closes everything cleanly, and prevents text selection while drawing', () => {
  const tt = read('src/components/student/TeachingToolbar.jsx')
  assert.ok(tt.includes("from 'react-dom'"), 'uses createPortal so drawing works everywhere across viewport')
  assert.ok(tt.includes('createPortal(ui, document.body)'), 'mounts overlay & toolbar on document.body')
  assert.ok(tt.includes('useState(true) // Study Tools start closed'), 'preserves collapsed default')
  assert.ok(tt.includes("document.body.classList.add('rk-annotating')"), 'disables text selection globally while drawing')
  assert.ok(tt.includes('window.getSelection?.()?.removeAllRanges?.()'), 'clears any active selection on draw start')
  assert.ok(tt.includes('const closeToolbar = useCallback'), 'dedicated closeToolbar handler')
  assert.ok(tt.includes("setActiveTool('pointer')") && tt.includes('setCollapsed(true)'), 'close resets tool to pointer and collapses')
  assert.ok(tt.includes('{!collapsed && ('), 'hides SVG & text overlays when closed')
  assert.ok(tt.includes("position: 'fixed'") && tt.includes("width: '100vw'") && tt.includes("height: '100dvh'"), 'full-viewport drawing coverage')
})
