/* Rich text helpers — pure string code (no DOM) so the same sanitizer runs in the builder, the student page and tests. */
const TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'mark', 'sub', 'sup', 'span', 'br', 'p', 'div', 'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'code', 'pre', 'blockquote', 'hr', 'small', 'font'])
const VOID = new Set(['br', 'img', 'hr'])
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template'])
const STYLE_PROPS = new Set(['color', 'background-color', 'background', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'vertical-align'])
const LANG_CLASS = /^(?:language|lang)-[a-z0-9+#-]{1,16}$/i
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }

export const escapeText = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const escAttr = (s = '') => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const decodeEntities = (s = '') => String(s).replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENT[m] ?? m)

export function cleanStyle(style = '') {
  const out = []
  String(style).split(';').forEach((decl) => {
    const i = decl.indexOf(':'); if (i < 1) return
    const prop = decl.slice(0, i).trim().toLowerCase(); const val = decl.slice(i + 1).trim()
    if (!STYLE_PROPS.has(prop) || !val) return
    if (/url\s*\(|expression|javascript|@import|[<>\\]/i.test(val) || !/^[\w\s#%.,()'"+/-]*$/.test(val)) return
    out.push(`${prop}:${val}`)
  })
  return out.join(';')
}
const safeHref = (u = '') => (/^(https?:\/\/|mailto:|tel:|#)/i.test(u.trim()) ? u.trim() : '')
export const safeImgSrc = (u = '') => (/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp);base64,|asset:)/i.test(u.trim()) ? u.trim() : '')

function parseAttrs(raw) {
  const attrs = {}
  const re = /([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
  let m
  while ((m = re.exec(raw))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  return attrs
}

/** Allow-list sanitizer. Unknown tags are unwrapped, scripts removed, event handlers/unsafe URLs/styles dropped. */
export function sanitizeHtml(html = '') {
  const src = String(html ?? '')
  const re = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g
  const stack = []; let out = ''; let skip = null; let m
  while ((m = re.exec(src))) {
    const tok = m[0]
    if (tok.startsWith('<!--')) continue
    if (!m[1]) { if (!skip) out += tok === '<' ? '&lt;' : tok.replace(/>/g, '&gt;'); continue }
    const name = m[1].toLowerCase(); const closing = tok[1] === '/'
    if (skip) { if (closing && name === skip) skip = null; continue }
    if (DROP_WITH_CONTENT.has(name)) { if (!closing && !tok.endsWith('/>')) skip = name; continue }
    if (!TAGS.has(name)) continue
    if (closing) {
      const at = stack.lastIndexOf(name); if (at < 0 || VOID.has(name)) continue
      while (stack.length > at) out += `</${stack.pop()}>`
      continue
    }
    const attrs = parseAttrs(m[2] || ''); let a = ''
    const st = attrs.style ? cleanStyle(attrs.style) : ''
    if (st) a += ` style="${escAttr(st)}"`
    if (attrs.class) { const cls = attrs.class.split(/\s+/).filter((c) => c === "mcq-odia-tr" || ((name === 'pre' || name === 'code') && LANG_CLASS.test(c))).join(" "); if (cls) a += ` class="${cls}"` }
    if (name === 'a') { const h = safeHref(attrs.href); if (h) a += ` href="${escAttr(h)}" target="_blank" rel="noopener noreferrer"` }
    if (name === 'img') { const s = safeImgSrc(attrs.src); if (!s) continue; a += ` src="${escAttr(s)}" alt="${escAttr(attrs.alt || '')}"`; if (/^\d{1,4}$/.test(attrs.width || '')) a += ` width="${attrs.width}"`; if (/^\d{1,4}$/.test(attrs.height || '')) a += ` height="${attrs.height}"` }
    if ((name === 'td' || name === 'th')) { if (/^\d{1,2}$/.test(attrs.colspan || '')) a += ` colspan="${attrs.colspan}"`; if (/^\d{1,2}$/.test(attrs.rowspan || '')) a += ` rowspan="${attrs.rowspan}"` }
    if (name === 'font') { const c = attrs.color && /^#?[\w]+$/.test(attrs.color) ? attrs.color : ''; if (c) a += ` color="${escAttr(c)}"` }
    out += `<${name}${a}>`
    if (!VOID.has(name)) stack.push(name)
  }
  while (stack.length) out += `</${stack.pop()}>`
  return out
}

export const hasMarkup = (s = '') => /<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i.test(String(s))
/** Value stored in a block → safe HTML. Legacy plain text (with line breaks) keeps working. */
export function richHtml(v) {
  const s = String(v ?? '')
  if (!s) return ''
  if (hasFence(s)) return fencedToHtml(s, (t) => (hasMarkup(t) ? sanitizeHtml(t) : inlineText(t)))
  return hasMarkup(s) ? sanitizeHtml(s) : plainToHtml(s)
}

/* ------------------------------------------------------------------ code blocks (paper-style <pre><code>) */
/** Split plain text at ```lang … ``` fences → [{ code:false, text } | { code:true, lang, text }]. An unclosed fence is left as plain text. */
export function splitFences(text = '') {
  const src = String(text ?? '')
  const out = []; const re = /```[ \t]*([A-Za-z0-9+#_-]*)[ \t]*\r?\n([\s\S]*?)\r?\n?```/g
  let last = 0; let m
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ code: false, text: src.slice(last, m.index) })
    out.push({ code: true, lang: m[1].toLowerCase(), text: m[2].replace(/\s+$/, '') })
    last = m.index + m[0].length
  }
  if (last < src.length) out.push({ code: false, text: src.slice(last) })
  return out
}
const preHtml = (lang, code) => `<pre${lang && LANG_CLASS.test(`language-${lang}`) ? ` class="language-${lang}"` : ''}><code>${escapeText(code)}</code></pre>`
const inlineText = (t) => escapeText(t).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\r?\n/g, '<br>')
export const hasFence = (s = '') => String(s ?? '').includes('```') && splitFences(s).some((x) => x.code)
/** Text containing ```fenced``` blocks → HTML. Code segments are always escaped (never parsed as tags); the text between them goes through `textFn`. */
export function fencedToHtml(text, textFn = inlineText) {
  const segs = splitFences(text)
  return segs.map((seg, i) => {
    if (seg.code) return preHtml(seg.lang, seg.text)
    let t = seg.text
    if (segs[i + 1]?.code) t = t.replace(/\r?\n$/, '') // the line break before a code block is not extra space
    if (segs[i - 1]?.code) t = t.replace(/^\r?\n/, '')
    return textFn(t)
  }).join('')
}
/** Plain text → safe HTML: line breaks, `inline code` pills and fenced code blocks. Text without any backtick renders exactly as before. */
export function plainToHtml(s = '') {
  const text = String(s ?? '')
  if (!text.includes('`')) return escapeText(text).replace(/\r?\n/g, '<br>')
  return fencedToHtml(text, inlineText)
}

export const CODE_LANGS = {
  js: 'JS', javascript: 'JS', mjs: 'JS', node: 'JS', jsx: 'REACT', react: 'REACT', tsx: 'REACT', ts: 'TS', typescript: 'TS',
  html: 'HTML', xml: 'HTML', css: 'CSS', scss: 'CSS', json: 'JSON', py: 'PY', python: 'PY', java: 'JAVA', c: 'C', cpp: 'C++', sql: 'SQL', sh: 'SH', bash: 'SH', shell: 'SH', text: 'CODE', plain: 'CODE', txt: 'CODE',
}
/** Language badge for a code block: the declared class (language-js …) wins, otherwise the code is sniffed. Always returns { id, label }. */
export function detectCodeLang(code = '', cls = '') {
  const declared = /(?:^|\s)(?:language|lang)-([a-z0-9+#-]+)/i.exec(String(cls || ''))?.[1]?.toLowerCase()
  if (declared && CODE_LANGS[declared]) return { id: declared, label: CODE_LANGS[declared] }
  if (declared) return { id: declared, label: declared.slice(0, 8).toUpperCase() }
  const c = String(code || '')
  if (/\buse(State|Effect|Ref|Memo|Callback)\b|ReactDOM|React\.|className=|<\w+[^>]*\bonClick=\{/.test(c)) return { id: 'jsx', label: 'REACT' }
  if (/^\s*<(!doctype|html|head|body|div|span|p|h[1-6]|ul|ol|li|a|img|button|form|input|table|section|nav|script|style)\b/i.test(c)) return { id: 'html', label: 'HTML' }
  if (/^\s*[{[]/.test(c)) { try { JSON.parse(c); return { id: 'json', label: 'JSON' } } catch { /* not JSON */ } }
  if (/\b(const|let|var|function|class)\s+[\w$]+|=>|console\.(log|warn|error)|\bimport\s.+\sfrom\s|document\./.test(c)) return { id: 'js', label: 'JS' }
  if (/^\s*(@media|@import|:root|[.#]?[a-z][\w-]*(\s*[>+~,.#:][\w-]+)*)\s*\{[^}]*:[^}]*\}/im.test(c) && !/\b(function|=>|const|let)\b/.test(c)) return { id: 'css', label: 'CSS' }
  return { id: 'code', label: 'CODE' }
}

/** Wrap every <pre> of already-sanitised HTML in a paper-style card: language badge + Copy button (see lib/codeCopy.js for the click handler).
 *  Only for READ-ONLY views: never feed the result back into an editable field. Running it twice is harmless. */
export function codeCards(html = '') {
  const src = String(html ?? '')
  if (!/<pre[\s>]/i.test(src) || src.includes('rk-code-bar')) return src
  return src.replace(/<pre((?:\s[^>]*)?)>([\s\S]*?)<\/pre>/gi, (m, attrs, inner) => {
    const tagged = /^\s*<code((?:\s[^>]*)?)>([\s\S]*?)<\/code>\s*$/i.exec(inner)
    const body = tagged ? tagged[2] : inner
    const cls = (/class="([^"]*)"/i.exec(`${attrs} ${tagged?.[1] || ''}`) || [])[1] || ''
    const lang = detectCodeLang(decodeEntities(body.replace(/<[^>]*>/g, '')), cls)
    return `<div class="rk-code" data-lang="${escAttr(lang.id)}"><div class="rk-code-bar"><span class="rk-code-lang">${escapeText(lang.label)}</span><button type="button" class="rk-code-copy" data-rk-copy aria-label="Copy code">Copy</button></div><pre class="rk-pre"><code>${body}</code></pre></div>`
  })
}
/** Read-only rendering of a stored rich value: sanitised + paper-style code cards. */
export const richHtmlView = (v) => codeCards(richHtml(v))
export const richToText = (v = '') => decodeEntities(String(v ?? '').replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()
export const isRichEmpty = (v) => !richToText(v) && !/<img\b/i.test(String(v ?? ''))

/** innerHTML of a contentEditable → value to store. Pure plain text stays plain; anything formatted is stored as safe HTML. */
export function fromEditable(html = '') {
  let h = sanitizeHtml(html)
  h = h.replace(/<div><br><\/div>/gi, '<br>').replace(/<\/div><div>/gi, '<br>').replace(/<\/?div>/gi, '<br>').replace(/(<br>)+$/i, '').replace(/^(<br>)+/i, '')
  if (!/<(?!br\b)[a-z]/i.test(h)) return decodeEntities(h.replace(/<br>/gi, '\n'))
  return h
}
