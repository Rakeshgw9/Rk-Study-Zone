import { DEFAULT_MCQ_SETTINGS, normalizeQuestion } from './mcq'

/**
 * Extract all MCQ blocks from a portal's content object, organized unit-wise and chapter-wise.
 * Returns normalized metadata and combined question lists without mutating the source content.
 */
export function extractPortalMcqs(content, scores = {}, attempts = {}) {
  const sourceUnits = Array.isArray(content?.units) ? content.units : []
  const units = []
  const allQuestions = []
  let totalChapters = 0
  let totalBlocks = 0

  sourceUnits.forEach((unit, unitIndex) => {
    const sourceChapters = Array.isArray(unit?.chapters) ? unit.chapters : []
    const chapters = []

    sourceChapters.forEach((chapter, chapterIndex) => {
      const sourceBlocks = Array.isArray(chapter?.blocks) ? chapter.blocks : []
      const mcqBlocks = sourceBlocks
        .filter((b) => b?.type === 'mcq' && Array.isArray(b?.data?.questions) && b.data.questions.length > 0)
        .map((b, blockIndex) => {
          const settings = { ...DEFAULT_MCQ_SETTINGS, ...(b.data?.settings || {}) }
          const normalizedQuestions = b.data.questions.map((raw, qIndex) => {
            const n = normalizeQuestion(raw)
            // Guarantee a globally unique key when combining multiple blocks into one unit/chapter view
            const bankKey = `${b.id}::${n.id || qIndex}`
            return {
              ...n,
              bankKey,
              sourceBlockId: b.id,
              sourceBlockTitle: b.data?.title || `MCQ Set ${blockIndex + 1}`,
              sourceBlockSettings: settings,
              unitId: unit.id,
              unitTitle: unit.title || `Unit ${unitIndex + 1}`,
              unitIndex,
              chapterId: chapter.id,
              chapterTitle: chapter.title || `Chapter ${chapterIndex + 1}`,
              chapterIndex,
            }
          })
          return {
            id: b.id,
            title: b.data?.title || `MCQ Set ${blockIndex + 1}`,
            description: b.data?.description || '',
            settings,
            questions: normalizedQuestions,
            rawBlock: b,
            questionCount: normalizedQuestions.length,
            lastScore: scores?.[b.id] || null,
            attemptsUsed: Number(attempts?.[b.id] || 0),
          }
        })

      if (mcqBlocks.length === 0) return

      const chapterQuestions = mcqBlocks.flatMap((blk) => blk.questions)
      totalChapters += 1
      totalBlocks += mcqBlocks.length
      allQuestions.push(...chapterQuestions)

      chapters.push({
        id: chapter.id,
        title: chapter.title || `Chapter ${chapterIndex + 1}`,
        description: chapter.description || '',
        chapterIndex,
        unitId: unit.id,
        unitTitle: unit.title || `Unit ${unitIndex + 1}`,
        unitIndex,
        blocks: mcqBlocks,
        questions: chapterQuestions,
        totalQuestions: chapterQuestions.length,
      })
    })

    if (chapters.length === 0) return

    const unitQuestions = chapters.flatMap((ch) => ch.questions)
    units.push({
      id: unit.id,
      title: unit.title || `Unit ${unitIndex + 1}`,
      color: unit.color || '#2563eb',
      icon: unit.icon || 'book',
      unitIndex,
      chapters,
      questions: unitQuestions,
      totalQuestions: unitQuestions.length,
      totalBlocks: chapters.reduce((sum, ch) => sum + ch.blocks.length, 0),
    })
  })

  return {
    units,
    allQuestions,
    totalUnits: units.length,
    totalChapters,
    totalBlocks,
    totalQuestions: allQuestions.length,
  }
}

/**
 * Check whether any question in a list contains Odia translation content.
 */
export function hasOdiaContent(questions = []) {
  return questions.some(
    (q) =>
      String(q?.odiaQuestion || '').trim() !== '' ||
      String(q?.odiaExplanation || '').trim() !== '' ||
      (Array.isArray(q?.odiaOptions) && q.odiaOptions.some((o) => String(o || '').trim() !== '')) ||
      (Array.isArray(q?.odiaOptionExplanations) && q.odiaOptionExplanations.some((e) => String(e || '').trim() !== ''))
  )
}

/**
 * Filter questions by search query, difficulty, and optional source block ID.
 */
export function filterMcqQuestions(questions = [], { query = '', difficulty = 'all', blockId = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  return questions.filter((item) => {
    if (blockId && blockId !== 'all' && item.sourceBlockId !== blockId) return false
    if (difficulty && difficulty !== 'all' && String(item.difficulty || '').toLowerCase() !== difficulty.toLowerCase()) {
      return false
    }
    if (!q) return true
    const haystack = [
      item.question,
      item.odiaQuestion,
      item.explanation,
      item.odiaExplanation,
      item.subject,
      item.sourceBlockTitle,
      item.chapterTitle,
      item.unitTitle,
      ...(Array.isArray(item.options) ? item.options : []),
      ...(Array.isArray(item.odiaOptions) ? item.odiaOptions : []),
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
}

/**
 * Build a synthetic MCQ block compatible with McqExamModal for combined Unit or Chapter exams.
 */
export function buildCombinedExamBlock({ id, title, description, questions, settings = {} }) {
  const normalized = (questions || []).map((q, idx) => ({
    ...normalizeQuestion(q),
    id: q.bankKey || `${q.id || 'q'}_${idx}`,
  }))
  const mergedSettings = {
    ...DEFAULT_MCQ_SETTINGS,
    totalQuestions: 0,
    timeLimitOn: true,
    timeLimit: Math.max(5, Math.ceil(normalized.length * 1)),
    negativeMarking: false,
    negativeValue: 0.25,
    randomizeQuestions: false,
    randomizeOptions: false,
    ...settings,
  }
  return {
    id: id || `combined_${Date.now()}`,
    type: 'mcq',
    data: {
      title: title || 'Practice Exam',
      description: description || `${normalized.length} MCQs combined practice exam.`,
      settings: mergedSettings,
      questions: normalized,
    },
  }
}

/**
 * Helper to return the indices of correct options for both single-choice and multiple-choice questions.
 */
export function correctIndicesOf(q) {
  if (!q) return []
  if (q.type === 'multiple') {
    return Array.isArray(q.answers) ? q.answers.filter((n) => Number.isInteger(n)) : []
  }
  return Number.isInteger(q.answer) && q.answer >= 0 ? [q.answer] : []
}
