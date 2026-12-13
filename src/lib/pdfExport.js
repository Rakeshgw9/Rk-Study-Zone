/**
 * RK Study Zone — "Save PDF" for a chapter (A4, opens the browser print dialog → Save as PDF)
 *
 * Publication / PowerPoint-infographic print layout:
 *  - Every block type is read from its REAL data fields (heading, body, items, example …).
 *  - Custom HTML / JSON Studio lessons are rendered in isolated Shadow DOM with a full infographic-style
 *    print stylesheet (styled section cards, bold large headings & Odia subheadings, bordered shaded tables
 *    with repeating thead and non-splitting rows, callouts, formula & example boxes, and compact image sizing).
 *  - Smart page-break control prevents giant half-page whitespace gaps while keeping headings with content
 *    and keeping table rows, figures, and compact cards intact.
 */
import { frameProps } from './blockRender'
import { findSectionGroup } from './sectionFinder'
import { normalizeTable } from './table'
import { playgroundText } from './playground'
import { hasFence, richHtml } from './richText'
import { exercisesOf } from './smartNotesConverter'

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** Regex fallback (no DOM available, e.g. unit tests). `/` and whitespace are both valid attribute separators, so both are covered. */
function cleanHtmlRegex(html) {
  return String(html)
    .replace(/<\s*(script|iframe|object|embed|noscript|style)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|iframe|object|embed|noscript|link|meta|base|form)\b[^>]*>/gi, '')
    .replace(/[\s/"'`]on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ' ')
    .replace(/(href|src|xlink:href|action|formaction|srcdoc)\s*=\s*(["']?)\s*(javascript|vbscript|data:text)[^"'>\s]*\2/gi, '$1=$2#$2')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .trim()
}
const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background', 'srcset']
const BAD_URL = /^\s*(javascript|vbscript|data:text|data:application)/i

/** Remove anything that could run script before HTML is put into the print page.
 *  In the browser the HTML is parsed (inert, no script runs) and cleaned node by node: dangerous elements, every on* handler,
 *  script-like URLs and srcdoc are removed. Without a DOM a stricter regex fallback is used. */
export function cleanHtml(html = '') {
  const src = String(html ?? '')
  if (typeof DOMParser === 'undefined') return cleanHtmlRegex(src)
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${src}`, 'text/html')
  doc.body.querySelectorAll('script,iframe,object,embed,noscript,link,meta,base,form,button,template,frame,frameset').forEach((n) => n.remove())
  doc.body.querySelectorAll('*').forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      const name = a.name.toLowerCase()
      if (name.startsWith('on') || name === 'srcdoc') { el.removeAttribute(a.name); continue }
      if (URL_ATTRS.includes(name) && BAD_URL.test(a.value.replace(/[\u0000-\u0020]+/g, ''))) el.removeAttribute(a.name)
    }
  })
  return doc.body.innerHTML.trim()
}
const hasText = (html = '') => /<img|<table|<video/i.test(html) || String(html).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() !== ''

/** Rewrites a lesson's CSS so it works inside a Shadow DOM wrapper and prints on paper */
export function shadowCss(css = '') {
  return String(css)
    .replace(/@import[^;]+;/g, '')
    .replace(/\bhtml\s+body\b/gi, '.rk-body')
    .replace(/(^|[\s,{}>+~(])(html|body)(?![\w-])/gi, '$1.rk-body')
    .replace(/:root/g, ':host')
    .replace(/\b(min-height|height|max-height)\s*:\s*[\d.]+(vh|dvh|svh|lvh)\b/gi, '$1:auto')
    .replace(/position\s*:\s*(fixed|sticky)/gi, 'position:relative')
}
const fontFaces = (css = '') => (String(css).match(/@font-face\s*{[^}]*}/gi) || []).join('\n')

/**
 * Full PowerPoint / Infographic Print CSS for Shadow DOM lesson blocks (JSON Studio & Custom HTML).
 * Uses crisp borders + exact-print tinted backgrounds so tables, cards, pills, and headings look
 * polished both with and without Chrome's "Background graphics" toggle.
 */
const PRINT_SHADOW_CSS = `
:host{display:block;font-family:Inter,"Noto Sans Oriya",-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0f172a}
.rk-body{display:block;height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;margin:0;padding:0;background:transparent!important;color:#1e293b;font-family:Inter,"Noto Sans Oriya",-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:10.5pt;line-height:1.55}
*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color-adjust:exact!important;box-sizing:border-box;animation-duration:.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;animation-fill-mode:forwards!important;transition:none!important}

/* Hide interactive / builder-only controls */
.js-note-btn,.js-media-ctl,.js-yt,.js-yt-link,.js-tools,.js-el-tools,.js-mini,.js-row-ctl,.js-inline-img-row,.js-img-add-more,.js-img-card-tools,.js-img-form,.js-img-alt-tag,.js-grip{display:none!important}
.js-yt-print{display:block!important;margin:6px 0;padding:6px 10px;background:#f8fafc!important;border:1px solid #cbd5e1;border-left:3.5px solid #dc2626;border-radius:6px;font-size:9.5pt;color:#334155;overflow-wrap:anywhere}

/* JSON Studio infographic container & section cards */
.json-artboard-content{max-height:none!important;overflow:visible!important;background:transparent!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important}
.json-artboard-content .js-sec{display:block;position:relative;background:#ffffff!important;border:1.25px solid #cbd5e1;border-top:3.5px solid #1d4ed8;border-radius:9px;padding:12px 15px;margin:0 0 12px;break-inside:auto;page-break-inside:auto}
.json-artboard-content .js-sec.js-structured-header{background:linear-gradient(135deg,#eff6ff 0%,#e0f2fe 100%)!important;border:1.5px solid #93c5fd;border-left:5px solid #1d4ed8;border-top:1.5px solid #93c5fd;padding:14px 16px;break-inside:avoid;page-break-inside:avoid}
.json-artboard-content .js-sec.js-heading-table{border-top-color:#1e40af}
.json-artboard-content .js-sec.js-callout-formula{background:#f0fdfa!important;border-color:#99f6e4;border-top-color:#0d9488}
.json-artboard-content .js-sec.js-heading-example{background:#fffbeb!important;border-color:#fde68a;border-top-color:#d97706}
.json-artboard-content .js-sec.js-heading-list{border-top-color:#0284c7}
.json-artboard-content .js-sec.js-heading-image{border-top-color:#7c3aed}

/* Infographic pill badge */
.json-artboard-content .js-pill{display:inline-block;font-size:8.5pt;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#1d4ed8!important;background:#dbeafe!important;border:1px solid #93c5fd;border-radius:999px;padding:2.5px 10px;margin:0 0 6px;break-after:avoid;page-break-after:avoid}

/* Prominent, bold headings & Odia subheadings */
.json-artboard-content .js-h{font-size:15.5pt!important;font-weight:800!important;color:#0f172a!important;line-height:1.28;margin:2px 0 6px;padding-bottom:5px;border-bottom:1.5px solid #dbeafe;break-after:avoid;page-break-after:avoid}
.json-artboard-content .js-structured-header .js-h{font-size:17.5pt!important;border-bottom-color:#93c5fd}
.json-artboard-content .js-odia-h{font-size:12.5pt!important;font-weight:700!important;color:#1e3a8a!important;background:#eff6ff!important;border-left:3.5px solid #2563eb;border-radius:4px;padding:5px 10px;margin:4px 0 8px;line-height:1.45;break-after:avoid;page-break-after:avoid}
.json-artboard-content .js-sub{font-size:12pt!important;font-weight:700!important;color:#1e40af!important;margin:4px 0 7px;line-height:1.38;break-after:avoid;page-break-after:avoid}
.json-artboard-content .js-odia-text{font-size:10.3pt;color:#1e293b!important;background:#f8fafc!important;border:1px solid #e2e8f0;border-left:3.5px solid #0ea5e9;border-radius:5px;padding:6px 10px;margin:5px 0 8px;line-height:1.55}
.json-artboard-content .js-odia-note{background:#fefce8!important;border-color:#fde047;border-left:3.5px solid #ca8a04;color:#422006!important;font-weight:600;margin-top:8px}

/* Paragraphs, lists, bold emphasis */
.json-artboard-content .js-pi{margin:0 0 8px}
.json-artboard-content .js-p{font-size:10.5pt;color:#1e293b!important;margin:0 0 5px;line-height:1.56}
.json-artboard-content strong,.json-artboard-content b{font-weight:700!important;color:#0f172a!important}
.json-artboard-content .js-list{margin:6px 0 6px 0;padding-left:20px;color:#1e293b}
.json-artboard-content .js-list li{margin:0 0 6px;padding-left:2px;break-inside:avoid;page-break-inside:avoid}
.json-artboard-content .js-list li::marker{color:#1d4ed8;font-weight:700}
.json-artboard-content .js-list.number{list-style-type:decimal}
.json-artboard-content .js-list.check{list-style-type:"✓ "}
.json-artboard-content .js-li-body > div:first-child{font-size:10.5pt;line-height:1.52}

/* Formula & Example infographic cards */
.json-artboard-content .js-fbox{background:#ffffff!important;border:1.25px solid #5eead4;border-left:4px solid #0d9488;border-radius:7px;padding:9px 12px;margin:7px 0;break-inside:avoid;page-break-inside:avoid}
.json-artboard-content .js-formula{font-size:12pt;font-weight:800;color:#0f766e!important;margin-bottom:4px}
.json-artboard-content .js-expl{font-size:10pt;color:#334155!important}
.json-artboard-content .js-ex-item{background:#ffffff!important;border:1.25px solid #fcd34d;border-left:4px solid #d97706;border-radius:7px;padding:9px 12px;margin:7px 0;break-inside:avoid;page-break-inside:avoid}
.json-artboard-content .js-ex-title{font-size:11.5pt;font-weight:700;color:#92400e!important;margin-bottom:4px}
.json-artboard-content .js-ex-body{font-size:10.3pt;color:#1e293b!important;line-height:1.5}

/* Professional Tables: crisp borders, shaded headers & alternating rows, zero broken cells */
.tbl-scroll,.tbl-scroll.responsive,.js-table-scroll,.js-table-wrap,.table-responsive{overflow:visible!important;max-width:100%!important;margin:8px 0!important;border-radius:0!important}
table,.tbl,.js-table{width:100%!important;border-collapse:collapse!important;border-spacing:0!important;table-layout:auto!important;margin:6px 0 8px!important;font-size:9.6pt!important;line-height:1.42!important;border:1.5px solid #64748b!important;background:#ffffff!important}
thead{display:table-header-group!important}
tfoot{display:table-footer-group!important}
tr{break-inside:avoid!important;page-break-inside:avoid!important}
table th,.tbl th,.js-table th{background:#1e3a8a!important;color:#ffffff!important;font-weight:700!important;font-size:9.8pt!important;padding:7px 9px!important;border:1px solid #1e3a8a!important;text-align:left!important;vertical-align:middle!important;min-width:0!important;word-break:break-word;overflow-wrap:break-word}
table td,.tbl td,.js-table td{padding:6.5px 9px!important;border:1px solid #cbd5e1!important;color:#1e293b!important;vertical-align:top!important;min-width:0!important;word-break:break-word;overflow-wrap:break-word}
table tbody tr:nth-child(odd) td,.js-table tbody tr:nth-child(odd) td{background:#ffffff!important}
table tbody tr:nth-child(even) td,.js-table tbody tr:nth-child(even) td{background:#f1f5f9!important}
table tbody tr td:first-child,.js-table tbody tr td:first-child{font-weight:600;color:#0f172a!important;background:#f8fafc!important}
table tbody tr:nth-child(even) td:first-child,.js-table tbody tr:nth-child(even) td:first-child{background:#e2e8f0!important}

/* Images & Infographics: fit cleanly without leaving giant white gaps */
img,svg,video{max-width:100%;height:auto}
.js-inline-images{display:block;margin:8px 0 4px}
.js-inline-img-item{margin:6px 0 8px;padding:8px 10px;background:#f8fafc!important;border:1px solid #cbd5e1;border-radius:8px;text-align:center;break-inside:avoid;page-break-inside:avoid}
.js-inline-img-head{font-size:10.5pt;font-weight:700;color:#1e3a8a!important;margin-bottom:5px;text-align:left;break-after:avoid}
.js-media,.js-img,figure{margin:6px auto;text-align:center;break-inside:avoid;page-break-inside:avoid}
.js-img img,figure img{max-width:96%!important;max-height:360px!important;width:auto!important;height:auto!important;object-fit:contain;display:block;margin:0 auto;border-radius:6px;border:1px solid #cbd5e1}
.js-caption,figcaption{font-size:9pt;color:#475569!important;font-style:italic;margin-top:4px;text-align:center}
.js-split{display:flex;gap:12px;align-items:flex-start}
.js-split.js-right{flex-direction:row-reverse}
.js-split > .js-media{flex:0 0 48%;max-width:48%}
.js-split > .js-split-text{flex:1 1 auto;min-width:0}

/* Code blocks & generic headings */
blockquote{border-left:3.5px solid #2563eb;background:#f8fafc!important;padding:7px 11px;margin:8px 0;border-radius:4px;break-inside:avoid;page-break-inside:avoid}
pre{break-inside:auto;white-space:pre-wrap;word-break:break-word;overflow:visible;max-width:100%;padding:9px 11px;margin:8px 0;background:#f8fafc!important;color:#0f172a!important;border:1px solid #cbd5e1;border-radius:6px;font:9pt/1.45 "JetBrains Mono",Consolas,"Courier New",monospace}
pre code{background:none!important;border:0;padding:0;font:inherit;color:inherit;white-space:inherit}
code{font-family:"JetBrains Mono",Consolas,"Courier New",monospace;font-size:.92em;background:#eef2ff!important;border:1px solid #c7d2fe;border-radius:4px;padding:0 4px;color:#1e1b4b!important}
h1,h2,h3,h4,h5{break-after:avoid;page-break-after:avoid;font-weight:700;color:#0f172a}
h1{font-size:18pt}h2{font-size:15pt}h3{font-size:13pt}h4{font-size:11.5pt}
`

const READY = ['heading-paragraph', 'heading-image', 'heading-list', 'heading-example', 'multi-heading', 'image-to-text']
const h = (tag, cls, inner) => (inner ? `<${tag} class="${cls}">${inner}</${tag}>` : '')

function readyBlockHtml(block) {
  const d = block.data || {}
  const t = block.template || block.type
  const heading = hasText(d.heading) ? `<h2 class="pdf-block-heading">${cleanHtml(d.heading).replace(/<\/?p[^>]*>/gi, '')}</h2>` : ''
  const body = (x) => (hasText(x) ? `<div class="pdf-paragraph">${cleanHtml(hasFence(x) ? richHtml(x) : x)}</div>` : '')
  let inner = ''
  if (t === 'multi-heading') {
    inner = (Array.isArray(d.sections) ? d.sections : [])
      .filter(Boolean)
      .map((x) => {
        const lvl = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(x.level) ? x.level : 'h2'
        return `<section class="pdf-subsection">${hasText(x.heading) ? `<${lvl} class="pdf-sub-h">${cleanHtml(x.heading).replace(/<\/?p[^>]*>/gi, '')}</${lvl}>` : ''}${body(x.body)}</section>`
      })
      .join('')
  } else {
    inner = heading
    if (t === 'heading-image') {
      if (d.image) inner += `<figure class="pdf-image-wrap"><img src="${esc(d.image)}" alt="${esc(d.imageAlt || '')}" class="pdf-img">${hasText(d.caption) ? `<figcaption class="pdf-caption">${cleanHtml(d.caption)}</figcaption>` : ''}</figure>`
      inner += body(d.body)
    } else if (t === 'heading-list') {
      inner += body(d.body)
      const items = (Array.isArray(d.items) ? d.items : []).filter(hasText)
      if (items.length) {
        const tag = d.listStyle === 'number' ? 'ol' : 'ul'
        inner += `<${tag} class="pdf-list">${items.map((i) => `<li>${cleanHtml(i)}</li>`).join('')}</${tag}>`
      }
    } else if (t === 'heading-example') {
      inner += body(d.body)
      if (hasText(d.exampleText)) inner += `<div class="pdf-example-box"><div class="pdf-example-badge">${cleanHtml(d.exampleTitle || 'Example').replace(/<[^>]*>/g, '')}</div><div>${cleanHtml(d.exampleText)}</div></div>`
    } else inner += body(d.body)
  }
  return inner ? `<div class="pdf-block pdf-ready-block">${inner}</div>` : ''
}

function tableHtml(block) {
  const d = block.data || {}
  const t = normalizeTable(d)
  const o = t.options || {}
  const rows = t.rows || []
  if (!rows.length) return ''
  const cell = (c, tag) => (c.cov ? '' : `<${tag}${c.cs > 1 ? ` colspan="${c.cs}"` : ''}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.st?.align ? ` style="text-align:${esc(c.st.align)}"` : ''}>${cleanHtml(c.t || '')}</${tag}>`)
  const head = o.header ? rows[0] : null
  const body = o.header ? rows.slice(1) : rows
  return `<div class="pdf-block pdf-table-block">
    ${o.showTitle !== false && d.title ? `<h3 class="pdf-table-title">${esc(d.title)}</h3>` : ''}
    ${d.caption ? `<p class="pdf-table-desc">${esc(d.caption)}</p>` : ''}
    <table class="pdf-table">${d.tableCaption ? `<caption>${esc(d.tableCaption)}</caption>` : ''}
      ${head ? `<thead><tr>${head.cells.map((c) => cell(c, 'th')).join('')}</tr></thead>` : ''}
      <tbody>${body.map((r) => `<tr>${r.cells.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</tbody>
    </table></div>`
}

const PDF_CODE_LIMIT = 8000
const codeBlock = (label, code) => {
  const c = String(code || '').replace(/\s+$/, '')
  if (!c.trim()) return ''
  const body = c.length > PDF_CODE_LIMIT ? `${c.slice(0, PDF_CODE_LIMIT)}\n… (shortened)` : c
  return `<div class="pdf-code-label">${esc(label)}</div><pre class="pdf-code">${esc(body)}</pre>`
}

/** Code Playground → title, language, concept notes and the starter code as plain, printable text.
 *  The teacher's solution code is deliberately NOT exported (a printed handout must not give the answer away). */
export function playgroundHtml(block) {
  const t = playgroundText(block.data || {})
  const d = block.data || {}
  const notes = hasText(d.notes) ? `<div class="pdf-paragraph">${cleanHtml(d.notes)}</div>` : ''
  const code = t.preset === 'JavaScript Console'
    ? codeBlock('JavaScript', t.js)
    : [codeBlock('HTML', t.html), codeBlock('CSS', t.css), codeBlock(t.jsLabel === 'JSX' ? 'JSX' : 'JavaScript', t.js)].join('')
  const inner = `${t.title ? `<h2 class="pdf-block-heading">${esc(t.title)}</h2>` : ''}<div class="pdf-code-kind">Code Playground · ${esc(t.preset)}</div>${notes}${code}`
  return `<div class="pdf-block pdf-playground-block">${inner}</div>`
}

/** PDF / Text to JSON → the practice questions as a printable list. Answers are deliberately NOT printed (a handout must not give them away). */
export function exercisesHtml(block) {
  const list = exercisesOf(block?.data?.json)
  if (!list.length) return ''
  const body = list.map((q) => `<li class="pdf-ex-q"><div class="pdf-ex-text">${cleanHtml(richHtml(q.question))}</div><ol class="pdf-ex-opts" type="A">${q.options.filter((o) => String(o).trim()).map((o) => `<li>${cleanHtml(richHtml(o))}</li>`).join('')}</ol></li>`).join('')
  return `<div class="pdf-block pdf-exercise-block"><h2 class="pdf-block-heading">Practice Exercise</h2><ol class="pdf-ex-list">${body}</ol></div>`
}

/** Collects the pieces of a custom HTML / JSON block: from the live snapshot if we have one, otherwise from its data */
function frameParts(block, snap) {
  if (snap) return { css: (snap.styles || []).join('\n'), links: snap.links || [], body: snap.body || '', bodyClass: snap.bodyClass || '', bodyStyle: snap.bodyStyle || '' }
  const fp = frameProps(block)
  if (!fp) return null
  return { css: fp.css || '', links: (fp.packages || []).filter((p) => p.type === 'css').map((p) => p.url), body: fp.html || '', bodyClass: '', bodyStyle: '' }
}

const PAGE_CSS = `
@page{size:A4 portrait;margin:12mm 12mm 14mm 12mm;@bottom-right{content:"Page " counter(page);font-size:8.5pt;color:#64748b;font-weight:600}}
*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color-adjust:exact!important}
html,body{margin:0;padding:0;background:#fff}
body{font-family:Inter,"Noto Sans Oriya",-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1e293b;line-height:1.55;font-size:10.5pt}
.pdf-header{border-bottom:2.5px solid #1d4ed8;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.pdf-brand{font-size:14.5pt;font-weight:800;color:#1e3a8a;letter-spacing:-.01em}.pdf-meta{font-size:8.8pt;color:#475569;text-align:right;font-weight:500}
.pdf-chapter-banner{background:linear-gradient(135deg,#1e3a8a 0%,#1d4ed8 100%)!important;color:#ffffff!important;border:1.5px solid #1e3a8a;border-left:6px solid #38bdf8;padding:14px 18px;margin-bottom:14px;border-radius:9px;break-inside:avoid}
.pdf-chapter-banner h1{font-size:20pt;font-weight:800;color:#ffffff!important;margin:0 0 4px;line-height:1.25}.pdf-chapter-banner p{color:#dbeafe!important;font-size:10.5pt;margin:0}
.pdf-block{margin:0 0 13px}
.pdf-ready-block{background:#ffffff;border:1.25px solid #cbd5e1;border-top:3.5px solid #1d4ed8;border-radius:9px;padding:12px 15px}
.pdf-block-heading{font-size:15.5pt;font-weight:800;color:#0f172a;border-bottom:1.5px solid #dbeafe;padding-bottom:5px;margin:0 0 9px;break-after:avoid;page-break-after:avoid}
.pdf-sub-h{font-size:12.5pt;font-weight:700;color:#1e3a8a;margin:10px 0 6px;break-after:avoid;page-break-after:avoid}
.pdf-paragraph{font-size:10.5pt;color:#1e293b;margin-bottom:8px;line-height:1.56}.pdf-paragraph p{margin:0 0 7px}
.pdf-image-wrap{text-align:center;margin:8px 0;padding:8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;break-inside:avoid;page-break-inside:avoid}
.pdf-img{max-width:96%;max-height:360px;object-fit:contain;border-radius:6px;border:1px solid #cbd5e1}
.pdf-caption{font-size:9pt;color:#475569;font-style:italic;margin-top:4px}
.pdf-list{margin:6px 0 10px 22px;padding:0;color:#1e293b}.pdf-list li{margin-bottom:5px;break-inside:avoid;page-break-inside:avoid}
.pdf-example-box{background:#fffbeb!important;border:1.25px solid #fcd34d;border-left:4px solid #d97706;border-radius:7px;padding:10px 13px;margin:9px 0;break-inside:avoid;page-break-inside:avoid}
.pdf-example-badge{display:inline-block;font-size:8.5pt;font-weight:800;text-transform:uppercase;background:#d97706!important;color:#fff!important;padding:2px 8px;border-radius:4px;margin-bottom:5px}
.pdf-table-block{background:#ffffff;border:1.25px solid #cbd5e1;border-top:3.5px solid #1e40af;border-radius:9px;padding:12px 14px}
.pdf-table-title{font-size:14pt;font-weight:800;margin:0 0 4px;color:#0f172a;break-after:avoid}.pdf-table-desc{font-size:10pt;color:#475569;margin:0 0 8px;break-after:avoid}
.pdf-table{width:100%;border-collapse:collapse;border-spacing:0;margin:6px 0;font-size:9.8pt;line-height:1.45;border:1.5px solid #64748b}
.pdf-table thead{display:table-header-group}
.pdf-table tfoot{display:table-footer-group}
.pdf-table caption{caption-side:bottom;font-size:9pt;color:#64748b;padding-top:4px}
.pdf-table th{background:#1e3a8a!important;color:#ffffff!important;font-weight:700!important;font-size:10pt;padding:7.5px 9px;border:1px solid #1e3a8a;text-align:left;vertical-align:middle}
.pdf-table td{padding:7px 9px;border:1px solid #cbd5e1;color:#1e293b;vertical-align:top;word-break:break-word;overflow-wrap:break-word}
.pdf-table tr{break-inside:avoid;page-break-inside:avoid}
.pdf-table tbody tr:nth-child(odd) td{background:#ffffff!important}
.pdf-table tbody tr:nth-child(even) td{background:#f1f5f9!important}
.pdf-table tbody tr td:first-child{font-weight:600;color:#0f172a;background:#f8fafc!important}
.pdf-table tbody tr:nth-child(even) td:first-child{background:#e2e8f0!important}
.pdf-media-note{border:1px dashed #94a3b8;background:#f8fafc;border-radius:6px;padding:9px 12px;color:#475569;font-size:10pt;break-inside:avoid}
.pdf-slides{display:grid;grid-template-columns:1fr 1fr;gap:10px}.pdf-slides figure{margin:0;break-inside:avoid}.pdf-slides img{width:100%;border-radius:6px;border:1px solid #cbd5e1}
.pdf-frame{display:block;margin:0 0 12px}
.pdf-code-kind{display:inline-block;font-size:8.5pt;font-weight:700;text-transform:uppercase;letter-spacing:.03em;background:#eef2ff;color:#3730a3;border:1px solid #c7d2fe;padding:2px 8px;border-radius:4px;margin:0 0 8px}
.pdf-code-label{font-size:9pt;font-weight:700;color:#475569;margin:8px 0 3px;break-after:avoid}
.pdf-code{margin:0 0 8px;padding:9px 11px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;font:9pt/1.45 "JetBrains Mono",Consolas,"Courier New",monospace;color:#0f172a;white-space:pre-wrap;word-break:break-word;break-inside:auto}
pre{margin:8px 0 10px;padding:9px 11px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;font:9pt/1.45 "JetBrains Mono",Consolas,"Courier New",monospace;color:#0f172a;white-space:pre-wrap;word-break:break-word;overflow:visible;max-width:100%;break-inside:auto;page-break-inside:auto}
pre code{background:none;border:0;padding:0;font:inherit;color:inherit;white-space:inherit}
code{font-family:"JetBrains Mono",Consolas,"Courier New",monospace;font-size:.92em;background:#eef2ff;border:1px solid #c7d2fe;border-radius:4px;padding:0 4px;color:#1e1b4b}
.pdf-ex-list{margin:6px 0 0 20px;padding:0}.pdf-ex-q{margin:0 0 12px;break-inside:avoid}.pdf-ex-opts{margin:4px 0 0 18px;padding:0;list-style-type:upper-alpha}.pdf-ex-opts li{margin:2px 0}
.pdf-footer{margin-top:18px;padding-top:8px;border-top:1.5px solid #cbd5e1;font-size:8.5pt;color:#64748b;display:flex;justify-content:space-between}
`

/** Builds the print document. Returns { html, shadows } — shadows are attached to .pdf-frame hosts after load. */
export function buildChapterPrint({ chapter, unit, portal, snaps = {} }) {
  const portalName = portal?.name || 'RK Study Zone'
  const shadows = []
  const fontCss = []
  const links = new Set()
  const parts = (chapter.blocks || [])
    .filter((b) => b.visible !== false && b.type !== 'mcq')
    .map((block) => {
      if (READY.includes(block.type)) return readyBlockHtml(block)
      if (block.type === 'table') return tableHtml(block)
      if (block.type === 'playground') return playgroundHtml(block)
      if (block.type === 'youtube') return block.data?.url ? `<div class="pdf-block pdf-media-note"><b>Video:</b> ${esc(block.data.heading || block.title || 'YouTube video')} — <span>${esc(block.data.url)}</span></div>` : ''
      if (block.type === 'slider') {
        const slides = (Array.isArray(block.data?.slides) ? block.data.slides : []).filter((s) => s && s.src)
        return slides.length ? `<div class="pdf-block">${h('h2', 'pdf-block-heading', esc(block.data?.heading || ''))}<div class="pdf-slides">${slides.map((s) => `<figure><img src="${esc(s.src)}" alt="">${s.caption || s.title ? `<figcaption class="pdf-caption">${esc(s.caption || s.title)}</figcaption>` : ''}</figure>`).join('')}</div></div>` : ''
      }
      if (block.type === 'html' || block.type === 'json' || block.type === 'pdfToJson') {
        const fp = frameParts(block, snaps[block.id])
        if (!fp || !fp.body) return ''
        fp.links.forEach((u) => links.add(u))
        fontCss.push(fontFaces(fp.css))
        shadows.push(fp)
        return `<div class="pdf-frame" data-shadow="${shadows.length - 1}"></div>${block.type === 'pdfToJson' ? exercisesHtml(block) : ''}`
      }
      return ''
    })
    .filter(Boolean)

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${esc(chapter.title || 'Chapter')} — ${esc(portalName)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Oriya:wght@400;600;700&display=swap" rel="stylesheet">
${[...links].map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join('\n')}
<style>${PAGE_CSS}\n${fontCss.join('\n')}</style></head><body class="pdf-export">
<div class="pdf-header"><div class="pdf-brand">${esc(portalName)}</div><div class="pdf-meta">${unit?.title ? `<div>Unit: ${esc(unit.title)}</div>` : ''}<div>Downloaded from RK Study Zone</div></div></div>
<div class="pdf-chapter-banner"><h1>${esc(chapter.title || 'Chapter')}</h1>${chapter.description ? `<p>${esc(chapter.description)}</p>` : ''}</div>
<div class="pdf-content">${parts.join('\n') || '<p>No lesson content is available in this chapter.</p>'}</div>
<div class="pdf-footer"><span>${esc(portalName)} — Study Materials</span><span>Print / Save as PDF</span></div>
</body></html>`
  return { html, shadows }
}

/** Fill each .pdf-frame host with its isolated lesson (Shadow DOM) and keep compact cards together */
export function mountShadows(doc, shadows) {
  doc.querySelectorAll('.pdf-frame').forEach((host) => {
    const s = shadows[Number(host.getAttribute('data-shadow'))]
    if (!s) return
    const root = host.attachShadow({ mode: 'open' })
    const links = s.links.map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join('')
    root.innerHTML = `${links}<style>${shadowCss(s.css)}</style><style>${PRINT_SHADOW_CSS}</style><div class="rk-body pdf-export ${esc(s.bodyClass)}" style="${esc(s.bodyStyle)}">${cleanHtml(s.body)}</div>`
  })
}

/** Keep only compact cards/sections together (< 340px) so taller sections and tables flow naturally without leaving giant white gaps. */
export function keepCardsTogether(doc) {
  doc.querySelectorAll('.pdf-frame').forEach((host) => {
    const wrap = host.shadowRoot?.querySelector('.rk-body')
    if (!wrap) return
    try {
      findSectionGroup(wrap).forEach((el) => {
        if (el.querySelector('table')) {
          el.style.breakInside = 'auto'
          el.style.pageBreakInside = 'auto'
          return
        }
        if (el.offsetHeight > 0 && el.offsetHeight < 340) {
          el.style.breakInside = 'avoid'
          el.style.pageBreakInside = 'avoid'
        } else {
          el.style.breakInside = 'auto'
          el.style.pageBreakInside = 'auto'
        }
      })
    } catch { /* ignore */ }
  })
}

/** Ask every lesson iframe on the page for a copy of what it currently shows */
export function requestFrameSnapshots(root = document, timeout = 3000) {
  const frames = Array.from(root.querySelectorAll('.lesson-block iframe'))
  const token = `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  return new Promise((resolve) => {
    const out = {}
    let pending = frames.length
    if (!pending) return resolve(out)
    let timer = null
    const finish = () => { window.removeEventListener('message', onMsg); clearTimeout(timer); resolve(out) }
    function onMsg(e) {
      const snap = e.data?.snap
      if (!snap || snap.token !== token) return
      const f = frames.find((x) => x.contentWindow === e.source)
      if (!f) return
      const id = (f.closest('.lesson-block')?.id || '').replace(/^b-/, '')
      if (id && !snap.error) out[id] = snap
      pending -= 1
      if (pending <= 0) finish()
    }
    window.addEventListener('message', onMsg)
    timer = setTimeout(finish, timeout)
    frames.forEach((f) => { try { f.contentWindow?.postMessage({ rkSnap: token }, '*') } catch { pending -= 1 } })
  })
}

/** Opens the print dialog (Save as PDF) for the chapter. */
export async function downloadChapterPdf({ chapter, unit, portal, snaps }) {
  const { html, shadows } = buildChapterPrint({ chapter, unit, portal, snaps })

  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;visibility:hidden'
  document.body.appendChild(iframe)
  const cleanup = () => { try { iframe.remove() } catch { /* already removed */ } }

  const doc = iframe.contentWindow.document
  doc.open(); doc.write(html); doc.close()
  mountShadows(doc, shadows)

  // wait for images + fonts (max 5 s) so nothing is missing on paper.
  // Images inside the Shadow DOM lessons are NOT part of doc.images, and loading="lazy" images in this off-screen frame would never load — collect them all and load eagerly.
  const allImages = () => {
    const list = Array.from(doc.images)
    doc.querySelectorAll('.pdf-frame').forEach((host) => { host.shadowRoot?.querySelectorAll('img').forEach((i) => list.push(i)) })
    return list
  }
  await new Promise((resolve) => {
    const imgs = allImages()
    imgs.forEach((i) => { i.loading = 'eager'; i.removeAttribute('loading') })
    const pending = imgs.filter((i) => !i.complete)
    let left = pending.length
    let done = false
    const finish = () => { if (!done) { done = true; resolve() } }
    const tick = () => { left -= 1; if (left <= 0) finish() }
    pending.forEach((i) => { i.addEventListener('load', tick, { once: true }); i.addEventListener('error', tick, { once: true }) })
    if (!left) finish()
    setTimeout(finish, 5000)
  })
  try { await Promise.race([doc.fonts?.ready, new Promise((r) => setTimeout(r, 3000))]) } catch { /* fonts API missing */ }
  // re-run the page-break measuring now that images / fonts have their final size
  keepCardsTogether(doc)

  const win = iframe.contentWindow
  win.addEventListener('afterprint', cleanup)
  setTimeout(cleanup, 10 * 60 * 1000)
  try { win.focus(); win.print() } catch (e) { cleanup(); throw e }
}
