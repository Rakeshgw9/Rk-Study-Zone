/**
 * Pure helpers for Admin Prep Materials Vault (validation, subject grouping, filtering, formatting).
 */

export const MATERIAL_TYPES = ['Note', 'JSON Guide', 'Reference', 'Other']

export function normalizeMaterialType(type) {
  const t = String(type || '').trim()
  return MATERIAL_TYPES.includes(t) ? t : 'Note'
}

export function validatePrepMaterial({ heading, subject, materialType, content }) {
  const cleanHeading = String(heading || '').trim()
  const cleanSubject = String(subject || '').trim()
  const cleanContent = typeof content === 'string' ? content : ''

  if (!cleanHeading) return { ok: false, error: 'Heading / Title is required.' }
  if (!cleanSubject) return { ok: false, error: 'Subject is required.' }

  return {
    ok: true,
    value: {
      heading: cleanHeading,
      subject: cleanSubject,
      materialType: normalizeMaterialType(materialType),
      content: cleanContent,
    },
  }
}

/** Return sorted unique subject names from existing materials (case-insensitive dedupe, preserving first label). */
export function extractSubjects(items = []) {
  const seen = new Map()
  for (const item of items) {
    const raw = String(item?.subject || '').trim()
    if (!raw) continue
    const key = raw.toLowerCase()
    if (!seen.has(key)) seen.set(key, raw)
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

/**
 * Filter materials by subject and search query (heading, subject, type, or content),
 * then group them alphabetically by Subject with newest items first inside each group.
 */
export function filterAndGroupMaterials(items = [], { subject = 'ALL', query = '' } = {}) {
  const subjFilter = String(subject || 'ALL').trim().toLowerCase()
  const q = String(query || '').trim().toLowerCase()

  const filtered = (items || []).filter((item) => {
    if (!item) return false
    if (subjFilter && subjFilter !== 'all') {
      if (String(item.subject || '').trim().toLowerCase() !== subjFilter) return false
    }
    if (q) {
      const hay = [item.heading, item.subject, item.materialType, item.content]
        .filter(Boolean)
        .join('\n')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const groupsMap = new Map()
  for (const item of filtered) {
    const label = String(item.subject || 'General').trim() || 'General'
    const key = label.toLowerCase()
    if (!groupsMap.has(key)) groupsMap.set(key, { subject: label, items: [] })
    groupsMap.get(key).items.push(item)
  }

  return Array.from(groupsMap.values())
    .sort((a, b) => a.subject.localeCompare(b.subject, undefined, { sensitivity: 'base' }))
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)),
    }))
}

/** Convert a Firestore Timestamp, Date, or epoch ms into a readable local date/time string */
export function formatMaterialTimestamp(ts) {
  const ms = typeof ts?.toMillis === 'function' ? ts.toMillis() : Number(ts)
  if (!ms || !Number.isFinite(ms)) return 'Just now'
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return new Date(ms).toLocaleString()
  }
}
