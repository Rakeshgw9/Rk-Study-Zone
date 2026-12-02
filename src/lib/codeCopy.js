/* Copy button of the paper-style code cards (see codeCards() in richText.js).
 * ONE delegated click listener serves every card on the page — notes, JSON Content cards, MCQ text, the student notes panel —
 * so no component needs its own handler and cards that are re-rendered with innerHTML keep working. */

/** Text of a code card's <pre>, exactly as written (a <br> that was stored instead of a newline becomes a newline again). */
export function codeTextOf(pre) {
  if (!pre) return ''
  const clone = pre.cloneNode(true)
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
  return clone.textContent.replace(/\n$/, '')
}

/** Clipboard write with a fallback for browsers / contexts without the async Clipboard API. Resolves true on success. */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall through to the legacy path */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta); ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch { return false }
}

let installed = false
export function installCodeCopy() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('click', async (e) => {
    const btn = e.target?.closest?.('[data-rk-copy]')
    if (!btn) return
    e.preventDefault(); e.stopPropagation()
    const card = btn.closest('.rk-code')
    const ok = await copyText(codeTextOf(card?.querySelector('pre')))
    btn.textContent = ok ? 'Copied!' : 'Copy failed'
    btn.classList.toggle('done', ok)
    clearTimeout(btn._rkTimer)
    btn._rkTimer = setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('done') }, 1600)
  })
}
