/* Code Playground — the student's OWN work (code + personal notes). Pure helpers (no React, no DOM; storage is injected),
 * so the save / restore rules can be unit-tested in plain Node.
 *
 * Stored shape (per playground block):  { code: { html, css, js }, notes, updatedAt }
 *  - localStorage (always):  key  rk_pg_<uid>_<portalId>_<blockId>   — instant, works offline, survives a refresh
 *  - studentData doc (optional sync):  studentData/{uid}_{portalId}.playground[blockId]  — follows the student to another device
 *    (the existing Firestore rule already lets a student write their own studentData document, so no rule change is needed)
 * Whichever copy has the newer `updatedAt` wins when the lesson opens. */
import { normalizePlayground } from './playground'

export const MAX_PG_FIELD = 60000 // per code field kept in a student's saved copy
export const MAX_PG_NOTES = 20000
export const MAX_SYNC_CHARS = 90000 // above this a block stays local-only (keeps the studentData document far below Firestore's 1 MB limit)

const s = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')

export const pgStorageKey = (uid, portalId, blockId) => `rk_pg_${uid || 'guest'}_${portalId || 'portal'}_${blockId}`

/** Anything → a clean saved record, or null when there is nothing usable (corrupt JSON, wrong type …). */
export function normalizeSaved(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const c = raw.code && typeof raw.code === 'object' ? raw.code : {}
  const out = { code: { html: s(c.html, MAX_PG_FIELD), css: s(c.css, MAX_PG_FIELD), js: s(c.js, MAX_PG_FIELD) }, notes: s(raw.notes, MAX_PG_NOTES), updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0 }
  if (!out.code.html && !out.code.css && !out.code.js && !out.notes) return null
  return out
}

export function loadSaved(storage, key) {
  try { return normalizeSaved(JSON.parse(storage.getItem(key))) } catch { return null }
}
/** Never throws (private mode / quota): returns whether the copy was stored. */
export function writeSaved(storage, key, saved) {
  try { storage.setItem(key, JSON.stringify(saved)); return true } catch { return false }
}
export function clearSaved(storage, key) {
  try { storage.removeItem(key); return true } catch { return false }
}

/** The newer of the two copies (either may be null). */
export const pickNewer = (a, b) => (!a ? b || null : !b ? a : (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a)

/** The teacher's starter code for the preset — what Reset restores. */
export function starterCode(data) {
  const d = normalizePlayground(data)
  return { html: d.html, css: d.css, js: d.js }
}

/** Has the student changed the starter code? */
export function isModified(data, code) {
  const st = starterCode(data)
  return ['html', 'css', 'js'].some((k) => (typeof code?.[k] === 'string' ? code[k] : st[k]) !== st[k])
}

/** The code the player shows: the student's saved code on top of the starter (missing fields fall back to the starter). */
export function mergeCode(data, saved) {
  const st = starterCode(data)
  const c = saved?.code || {}
  return { html: typeof c.html === 'string' && saved ? c.html : st.html, css: typeof c.css === 'string' && saved ? c.css : st.css, js: typeof c.js === 'string' && saved ? c.js : st.js }
}

export const syncSize = (saved) => (saved ? saved.code.html.length + saved.code.css.length + saved.code.js.length + saved.notes.length : 0)
export const canSync = (saved) => !!saved && syncSize(saved) <= MAX_SYNC_CHARS

/** studentData → the saved record of one block (or null). */
export const savedFromStudent = (sd, blockId) => normalizeSaved(sd?.playground?.[blockId])

/** Returns a NEW studentData object with this block's record set (null removes it). Everything else is kept as it is. */
export function withSaved(sd, blockId, saved) {
  const next = { ...(sd?.playground || {}) }
  if (saved) next[blockId] = saved
  else delete next[blockId]
  return { ...sd, playground: next }
}

/** Only the Solution toggle is gated by the teacher: it exists when solution code was written. */
export const hasSolution = (data) => !!normalizePlayground(data).solutionJs.trim()
