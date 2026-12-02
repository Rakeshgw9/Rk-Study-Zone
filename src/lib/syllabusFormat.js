/**
 * Syllabus JSON parser, normalizer, and plain-text formatter.
 * Converts structured or generic JSON syllabi into a clean, readable view model
 * (never exposing raw JSON syntax) and falls back gracefully for plain text / invalid JSON.
 */

const TITLE_KEYS = ['title', 'syllabusTitle', 'name', 'heading', 'courseTitle']
const EXAM_KEYS = ['exam', 'examName', 'examination', 'course', 'program']
const SUBJECT_KEYS = ['subject', 'subjectName', 'paper', 'discipline', 'stream']
const TYPE_KEYS = ['syllabusType', 'type', 'category', 'level', 'examType', 'mode']
const DESC_KEYS = ['description', 'overview', 'summary', 'subtitle', 'note', 'notes', 'instructions']

const PART_ARRAY_KEYS = ['parts', 'papers', 'groups', 'tracks', 'divisions']
const SECTION_ARRAY_KEYS = ['sections', 'units', 'modules', 'chapters', 'blocks', 'segments', 'categories']
const TOPIC_ARRAY_KEYS = ['topics', 'subtopics', 'items', 'points', 'contents', 'lessons', 'outcomes', 'syllabus', 'list']

const RESERVED_TOP_KEYS = new Set([
  ...TITLE_KEYS,
  ...EXAM_KEYS,
  ...SUBJECT_KEYS,
  ...TYPE_KEYS,
  ...DESC_KEYS,
  ...PART_ARRAY_KEYS,
  ...SECTION_ARRAY_KEYS,
  ...TOPIC_ARRAY_KEYS,
])

/** Convert camelCase / snake_case / kebab-case keys to readable Title Case labels */
export function humanizeKey(key) {
  if (!key || typeof key !== 'string') return ''
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function pickString(obj, keys) {
  if (!obj || typeof obj !== 'object') return ''
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
    if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  }
  return ''
}

function firstArrayField(obj, keys) {
  if (!obj || typeof obj !== 'object') return null
  for (const k of keys) {
    if (Array.isArray(obj[k]) && obj[k].length > 0) return { key: k, list: obj[k] }
  }
  return null
}

function scalarText(val) {
  if (val === null || val === undefined) return ''
  if (typeof val === 'string') return val.trim()
  if (typeof val === 'number' || typeof val === 'boolean') return String(val)
  return ''
}

/** Normalize a topic entry (string, number, or nested object) into { text, subtopics[] } */
function normalizeTopic(item) {
  if (item === null || item === undefined) return null
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
    const text = String(item).trim()
    return text ? { text, subtopics: [] } : null
  }
  if (Array.isArray(item)) {
    const flat = item.map((x) => normalizeTopic(x)).filter(Boolean)
    if (!flat.length) return null
    return {
      text: flat[0].text,
      subtopics: [
        ...flat[0].subtopics,
        ...flat.slice(1).flatMap((t) => [t.text, ...t.subtopics]),
      ],
    }
  }
  if (typeof item === 'object') {
    const primary = pickString(item, ['title', 'topic', 'name', 'heading', 'label', 'text', 'description'])
    const detail = pickString(item, ['description', 'details', 'summary', 'note', 'notes'])
    const text = primary && detail && detail !== primary ? `${primary} — ${detail}` : primary || detail
    const subtopics = []

    const childArr = firstArrayField(item, TOPIC_ARRAY_KEYS)
    if (childArr) {
      for (const child of childArr.list) {
        const norm = normalizeTopic(child)
        if (norm) {
          subtopics.push(norm.text, ...norm.subtopics)
        }
      }
    }

    // Collect any remaining informative keys without dumping JSON syntax
    for (const [k, v] of Object.entries(item)) {
      if (['id', 'code', 'number', 'title', 'topic', 'name', 'heading', 'label', 'text', 'description', 'details', 'summary', 'note', 'notes', ...(childArr ? [childArr.key] : [])].includes(k)) {
        continue
      }
      if (Array.isArray(v)) {
        for (const el of v) {
          const norm = normalizeTopic(el)
          if (norm) subtopics.push(norm.text, ...norm.subtopics)
        }
      } else {
        const s = scalarText(v)
        if (s) subtopics.push(`${humanizeKey(k)}: ${s}`)
      }
    }

    if (text) return { text, subtopics }
    if (subtopics.length > 0) return { text: subtopics[0], subtopics: subtopics.slice(1) }
  }
  return null
}

/** Normalize a section entry into { id, title, description, topics[] } */
function normalizeSection(sec, idx) {
  if (sec === null || sec === undefined) return null
  if (typeof sec === 'string' || typeof sec === 'number') {
    const t = String(sec).trim()
    return t ? { id: String(idx + 1), title: t, description: '', topics: [] } : null
  }
  if (typeof sec !== 'object' || Array.isArray(sec)) {
    const norm = normalizeTopic(sec)
    return norm ? { id: String(idx + 1), title: norm.text, description: '', topics: norm.subtopics.map((s) => ({ text: s, subtopics: [] })) } : null
  }

  const rawId = pickString(sec, ['id', 'number', 'no', 'code', 'index'])
  const title = pickString(sec, ['title', 'name', 'heading', 'section', 'unit', 'module', 'chapter', 'label'])
  const description = pickString(sec, DESC_KEYS)

  const topics = []
  const topicField = firstArrayField(sec, TOPIC_ARRAY_KEYS)
  if (topicField) {
    for (const t of topicField.list) {
      const norm = normalizeTopic(t)
      if (norm) topics.push(norm)
    }
  }

  // Handle nested sub-sections inside a section (e.g. unit -> chapters -> topics)
  const nestedSections = firstArrayField(sec, SECTION_ARRAY_KEYS)
  if (nestedSections) {
    for (const sub of nestedSections.list) {
      const normSub = normalizeTopic(sub)
      if (normSub) topics.push(normSub)
    }
  }

  // If neither topics nor nested sections matched known keys, gather any remaining arrays/scalars
  if (!topics.length) {
    for (const [k, v] of Object.entries(sec)) {
      if (['id', 'number', 'no', 'code', 'index', 'title', 'name', 'heading', 'section', 'unit', 'module', 'chapter', 'label', ...DESC_KEYS].includes(k)) {
        continue
      }
      if (Array.isArray(v)) {
        for (const el of v) {
          const norm = normalizeTopic(el)
          if (norm) topics.push(norm)
        }
      } else if (v && typeof v === 'object') {
        const norm = normalizeTopic(v)
        if (norm) topics.push(norm)
      } else {
        const s = scalarText(v)
        if (s) topics.push({ text: `${humanizeKey(k)}: ${s}`, subtopics: [] })
      }
    }
  }

  if (!title && !description && !topics.length) return null
  return {
    id: rawId || String(idx + 1),
    title: title || `Section ${idx + 1}`,
    description,
    topics,
  }
}

/** Normalize a part entry into { partLabel, title, description, sections[] } */
function normalizePart(part, idx) {
  if (part === null || part === undefined) return null
  if (typeof part === 'string' || typeof part === 'number') {
    const t = String(part).trim()
    return t ? { partLabel: '', title: t, description: '', sections: [] } : null
  }
  if (typeof part !== 'object' || Array.isArray(part)) return null

  const partLabel = pickString(part, ['part', 'paper', 'code', 'label', 'group'])
  const title = pickString(part, ['title', 'name', 'heading', 'subject'])
  const description = pickString(part, DESC_KEYS)

  const sections = []
  const secField = firstArrayField(part, SECTION_ARRAY_KEYS)
  if (secField) {
    secField.list.forEach((s, sIdx) => {
      const norm = normalizeSection(s, sIdx)
      if (norm) sections.push(norm)
    })
  } else {
    // Part may directly contain topics without an intermediate sections array
    const topicField = firstArrayField(part, TOPIC_ARRAY_KEYS)
    if (topicField) {
      const topics = topicField.list.map((t) => normalizeTopic(t)).filter(Boolean)
      if (topics.length) {
        sections.push({
          id: '1',
          title: title || partLabel || `Part ${idx + 1}`,
          description: '',
          topics,
        })
      }
    } else {
      // Generic nested object/array fields inside part
      let autoIdx = 0
      for (const [k, v] of Object.entries(part)) {
        if (['part', 'paper', 'code', 'label', 'group', 'title', 'name', 'heading', 'subject', ...DESC_KEYS].includes(k)) {
          continue
        }
        if (Array.isArray(v) && v.length) {
          const topics = v.map((el) => normalizeTopic(el)).filter(Boolean)
          if (topics.length) {
            autoIdx += 1
            sections.push({ id: String(autoIdx), title: humanizeKey(k), description: '', topics })
          }
        } else if (v && typeof v === 'object') {
          const norm = normalizeSection({ title: humanizeKey(k), ...v }, autoIdx)
          if (norm) {
            autoIdx += 1
            sections.push(norm)
          }
        }
      }
    }
  }

  if (!partLabel && !title && !description && !sections.length) return null
  return {
    partLabel,
    title: title || (!partLabel ? `Part ${idx + 1}` : ''),
    description,
    sections,
  }
}

/**
 * Parse raw syllabus text.
 * Returns:
 *   { isStructured: true, title, exam, subject, syllabusType, description, meta, parts }
 * or fallback:
 *   { isStructured: false, plainText }
 */
export function parseSyllabusJson(rawText, fileName = '', mimeType = '') {
  const raw = typeof rawText === 'string' ? rawText : ''
  const trimmed = raw.trim()
  if (!trimmed) return { isStructured: false, plainText: '' }

  const looksJson =
    mimeType === 'application/json' ||
    /\.json$/i.test(fileName || '') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')

  if (!looksJson) {
    return { isStructured: false, plainText: raw }
  }

  let data
  try {
    data = JSON.parse(trimmed)
  } catch {
    return { isStructured: false, plainText: raw }
  }

  if (!data || typeof data !== 'object') {
    return { isStructured: false, plainText: scalarText(data) || raw }
  }

  // Case 1: Top-level JSON array
  if (Array.isArray(data)) {
    const looksLikeParts = data.some(
      (item) => item && typeof item === 'object' && (firstArrayField(item, SECTION_ARRAY_KEYS) || item.part)
    )
    const parts = looksLikeParts
      ? data.map((p, i) => normalizePart(p, i)).filter(Boolean)
      : [
          {
            partLabel: '',
            title: '',
            description: '',
            sections: data.map((s, i) => normalizeSection(s, i)).filter(Boolean),
          },
        ]

    const fallbackTitle = (fileName || '').replace(/\.json$/i, '').replace(/[_-]+/g, ' ').trim()
    return {
      isStructured: true,
      title: fallbackTitle || 'Course Syllabus',
      exam: '',
      subject: '',
      syllabusType: '',
      description: '',
      meta: [],
      parts: parts.filter((p) => p.sections.length > 0 || p.title || p.partLabel),
    }
  }

  // Case 2: Top-level JSON object
  const title = pickString(data, TITLE_KEYS) || (fileName || '').replace(/\.json$/i, '').replace(/[_-]+/g, ' ').trim()
  const exam = pickString(data, EXAM_KEYS)
  const subject = pickString(data, SUBJECT_KEYS)
  const syllabusType = pickString(data, TYPE_KEYS)
  const description = pickString(data, DESC_KEYS)

  const meta = []
  const parts = []

  const partField = firstArrayField(data, PART_ARRAY_KEYS)
  if (partField) {
    partField.list.forEach((p, idx) => {
      const norm = normalizePart(p, idx)
      if (norm) parts.push(norm)
    })
  } else {
    const secField = firstArrayField(data, SECTION_ARRAY_KEYS)
    if (secField) {
      const sections = secField.list.map((s, idx) => normalizeSection(s, idx)).filter(Boolean)
      if (sections.length) {
        parts.push({ partLabel: '', title: '', description: '', sections })
      }
    } else {
      const topicField = firstArrayField(data, TOPIC_ARRAY_KEYS)
      if (topicField) {
        const topics = topicField.list.map((t) => normalizeTopic(t)).filter(Boolean)
        if (topics.length) {
          parts.push({
            partLabel: '',
            title: '',
            description: '',
            sections: [{ id: '1', title: 'Topics', description: '', topics }],
          })
        }
      }
    }
  }

  // Collect extra top-level metadata scalars & any uncaptured nested sections/objects
  const extraSections = []
  for (const [k, v] of Object.entries(data)) {
    if (RESERVED_TOP_KEYS.has(k)) continue
    if (Array.isArray(v) && v.length) {
      const hasObjectsWithSections = v.some(
        (el) => el && typeof el === 'object' && (firstArrayField(el, SECTION_ARRAY_KEYS) || firstArrayField(el, TOPIC_ARRAY_KEYS))
      )
      if (hasObjectsWithSections && parts.length === 0) {
        v.forEach((el, idx) => {
          const norm = normalizePart(el, idx)
          if (norm) parts.push(norm)
        })
      } else {
        const topics = v.map((el) => normalizeTopic(el)).filter(Boolean)
        if (topics.length) {
          extraSections.push({ id: String(extraSections.length + 1), title: humanizeKey(k), description: '', topics })
        }
      }
    } else if (v && typeof v === 'object') {
      const norm = normalizeSection({ title: humanizeKey(k), ...v }, extraSections.length)
      if (norm) extraSections.push(norm)
    } else {
      const s = scalarText(v)
      if (s) meta.push({ label: humanizeKey(k), value: s })
    }
  }

  if (extraSections.length) {
    parts.push({
      partLabel: '',
      title: parts.length > 0 ? 'Additional Details' : '',
      description: '',
      sections: extraSections,
    })
  }

  return {
    isStructured: true,
    title: title || 'Course Syllabus',
    exam,
    subject,
    syllabusType,
    description,
    meta,
    parts,
  }
}

/**
 * Convert a parsed structured syllabus into a clean, readable plain-text document for .txt download.
 */
export function syllabusToPlainText(parsed, fallbackTitle = 'Syllabus') {
  if (!parsed) return ''
  if (!parsed.isStructured) return parsed.plainText || ''

  const lines = []
  const heading = parsed.title || fallbackTitle || 'Syllabus'
  lines.push(heading)
  lines.push('='.repeat(Math.min(Math.max(heading.length, 24), 72)))

  const metaLines = []
  if (parsed.exam) metaLines.push(`Exam: ${parsed.exam}`)
  if (parsed.subject) metaLines.push(`Subject: ${parsed.subject}`)
  if (parsed.syllabusType) metaLines.push(`Syllabus Type: ${parsed.syllabusType}`)
  for (const m of parsed.meta || []) {
    if (m.label && m.value) metaLines.push(`${m.label}: ${m.value}`)
  }
  if (metaLines.length) {
    lines.push(...metaLines)
  }
  if (parsed.description) {
    lines.push('', parsed.description)
  }

  for (const part of parsed.parts || []) {
    lines.push('')
    const partHeading = [part.partLabel, part.title].filter(Boolean).join(' — ')
    if (partHeading) {
      lines.push(partHeading)
      lines.push('-'.repeat(Math.min(Math.max(partHeading.length, 20), 64)))
    }
    if (part.description) {
      lines.push(part.description)
    }
    for (let i = 0; i < (part.sections || []).length; i += 1) {
      const sec = part.sections[i]
      const num = sec.id || String(i + 1)
      lines.push('', `${num}. ${sec.title}`)
      if (sec.description) lines.push(`   ${sec.description}`)
      for (const topic of sec.topics || []) {
        lines.push(`   • ${topic.text}`)
        for (const sub of topic.subtopics || []) {
          lines.push(`     - ${sub}`)
        }
      }
    }
  }

  return `${lines.join('\n').trim()}\n`
}
