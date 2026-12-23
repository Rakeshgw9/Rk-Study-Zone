import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  LuArrowLeft,
  LuArrowRight,
  LuBookOpen,
  LuCheck,
  LuChevronDown,
  LuChevronRight,
  LuCircleAlert,
  LuCircleCheck,
  LuClipboardList,
  LuClock,
  LuEye,
  LuEyeOff,
  LuFlag,
  LuLayers,
  LuListTree,
  LuSearch,
  LuTarget,
  LuTrophy,
  LuX,
} from 'react-icons/lu'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import StudentHeader from '../components/student/StudentHeader'
import McqExamModal from '../components/mcq/McqExamModal'
import { portalVisual } from '../components/portalIcon'
import { useToast } from '../components/Toast'
import { CourseGridSkeleton, PageLoader } from '../components/ui/Loaders'
import { RichHtml } from '../components/ui/RichText'
import { useAuth } from '../context/AuthContext'
import { plural } from '../lib/blockLabel'
import { averageScore } from '../lib/activity'
import {
  buildCombinedExamBlock,
  correctIndicesOf,
  extractPortalMcqs,
  filterMcqQuestions,
  hasOdiaContent,
} from '../lib/mcqBank'
import { overallProgress, visibleContent } from '../lib/progress'
import { isAdminRole, isStaffRole } from '../services/authService'
import { loadDraft, loadPublished } from '../services/contentService'
import { sendNotification } from '../services/notificationService'
import { getPortal, listActivePortals } from '../services/portalService'
import { enroll, loadStudentData, saveStudentData, syncEnrollmentProgress } from '../services/studentService'

const LETTERS = 'ABCDEFGH'

function McqDirectoryView({ user }) {
  const navigate = useNavigate()
  const [items, setItems] = useState(null)
  const [err, setErr] = useState(false)
  const [q, setQ] = useState('')

  useEffect(() => {
    if (!user) return
    let alive = true
    ;(async () => {
      try {
        const portals = await listActivePortals()
        const rows = await Promise.all(
          portals.map(async (p) => {
            const c = await loadPublished(p.id).catch(() => null)
            if (!c?.units?.length) return null
            const vc = visibleContent(c)
            const sd = await loadStudentData(user.uid, p.id)
            const bank = extractPortalMcqs(vc, sd.scores, sd.attempts)
            if (bank.totalQuestions === 0) return null
            return { portal: p, bank }
          })
        )
        if (alive) setItems(rows.filter(Boolean))
      } catch (e) {
        console.error(e)
        if (alive) {
          setErr(true)
          setItems([])
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [user])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return items || []
    return (items || []).filter(
      (x) =>
        x.portal.name?.toLowerCase().includes(term) ||
        x.portal.description?.toLowerCase().includes(term) ||
        x.bank.units.some((u) => u.title.toLowerCase().includes(term))
    )
  }, [items, q])

  const onNav = (k) => {
    if (k === 'home' || k === 'courses') navigate('/learn')
    else if (k === 'progress') navigate('/learn?tab=progress')
    else if (k === 'bookmarks' || k === 'notes') navigate('/learn?tab=bookmarks')
  }

  return (
    <div className="st-shell">
      <StudentHeader active="practice" onNav={onNav} user={user} search={q} onSearch={setQ} />
      <main className="st-home container-xl mcqb-page">
        <div className="mcqb-hero">
          <div className="mcqb-hero-left">
            <button type="button" className="mcqb-back" onClick={() => navigate('/learn')}>
              <LuArrowLeft /> Back to My Courses
            </button>
            <h1>MCQ Bank — Study &amp; Exam</h1>
            <p className="mcqb-hero-sub">
              Read unit-wise and chapter-wise MCQs with answers and explanations, then test yourself in Exam Mode.
            </p>
          </div>
          {items && items.length > 0 && (
            <div className="mcqb-stats">
              <span className="mcqb-stat-pill">
                <LuLayers /> <strong>{items.length}</strong> {items.length === 1 ? 'Course' : 'Courses'}
              </span>
              <span className="mcqb-stat-pill">
                <LuTarget /> <strong>{items.reduce((s, x) => s + x.bank.totalQuestions, 0)}</strong> Total MCQs
              </span>
            </div>
          )}
        </div>

        {items === null ? (
          <CourseGridSkeleton withOverview={false} />
        ) : err ? (
          <div className="st-empty">
            <LuCircleAlert /> Could not load MCQ banks. Please try again.
          </div>
        ) : filtered.length === 0 ? (
          <div className="st-empty">
            <LuTarget />
            <b>{items.length ? 'No MCQ courses match your search' : 'No MCQs published yet'}</b>
            <span>Once teachers publish MCQs in a course, they will appear here unit-wise and chapter-wise.</span>
          </div>
        ) : (
          <div className="mcqb-dir-grid">
            {filtered.map(({ portal, bank }) => {
              const { Icon, tone } = portalVisual(portal)
              return (
                <button
                  key={portal.id}
                  type="button"
                  className="mcqb-dir-card"
                  onClick={() => navigate(`/learn/${portal.id}/mcqs`)}
                >
                  <div className={`mcqb-dir-cover tone-${tone}`}>
                    {portal.coverUrl && <img src={portal.coverUrl} alt="" loading="lazy" decoding="async" />}
                    <span className="fs-2">
                      <Icon />
                    </span>
                    <span className="mcqb-dir-qbadge">
                      <LuTarget /> {bank.totalQuestions} MCQs
                    </span>
                  </div>
                  <div className="mcqb-dir-body">
                    <b>{portal.name}</b>
                    <span className="mcqb-dir-meta">
                      {plural(bank.totalUnits, 'unit')} · {plural(bank.totalChapters, 'chapter')} ·{' '}
                      {plural(bank.totalBlocks, 'MCQ set')}
                    </span>
                    <div className="mcqb-dir-foot">
                      <span>Study Answers &amp; Take Exam</span>
                      <LuArrowRight />
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}

function PortalMcqBankView({ portalId, user }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const wantDraft = params.get('draft') === '1'
  const isDraft = wantDraft && isStaffRole(user?.role)

  const [state, setState] = useState('loading') // loading | ready | missing | empty | error
  const [portal, setPortal] = useState(null)
  const [rawContent, setRawContent] = useState(null)
  const [sd, setSd] = useState(null)

  // Selection state (unit + chapter)
  const [selectedUnitId, setSelectedUnitId] = useState(params.get('unit') || 'all')
  const [selectedChapterId, setSelectedChapterId] = useState(params.get('chapter') || '')
  const [openUnits, setOpenUnits] = useState({})
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [mode, setMode] = useState(params.get('tab') === 'exam' ? 'exam' : 'study') // study | exam

  // Prevent background scroll when mobile Units & Chapters drawer is open
  useEffect(() => {
    if (!drawerOpen) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [drawerOpen])

  // Study controls
  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useState('all')
  const [selectedSetId, setSelectedSetId] = useState('all')
  const [showAnswers, setShowAnswers] = useState(true)
  const [showExplanations, setShowExplanations] = useState(false)
  const [openCardExp, setOpenCardExp] = useState({})
  const [lang, setLang] = useState('both') // both | en | od

  // Combined exam quick config
  const [examShuffle, setExamShuffle] = useState(false)
  const [examTimerOn, setExamTimerOn] = useState(true)
  const [examNegOn, setExamNegOn] = useState(false)
  const [activeExamBlock, setActiveExamBlock] = useState(null)
  const [examModalOpen, setExamModalOpen] = useState(false)

  useEffect(() => {
    if (!user || !portalId) return
    let alive = true
    ;(async () => {
      try {
        const p = await getPortal(portalId)
        if (!alive) return
        if (!p) return setState('missing')
        const draftOk = wantDraft && isStaffRole(user.role) && (isAdminRole(user.role) || p.ownerId === user.uid)
        const c = draftOk ? await loadDraft(portalId) : await loadPublished(portalId)
        if (!alive) return
        if (!c?.units?.length) {
          setPortal(p)
          return setState('empty')
        }
        if (!draftOk && p.status !== 'active' && !isStaffRole(user.role)) return setState('missing')
        const data = await loadStudentData(user.uid, portalId)
        if (!draftOk) enroll(user, p)
        if (!alive) return
        setPortal(p)
        setRawContent(c)
        setSd(data)
        setState('ready')
      } catch (e) {
        console.error(e)
        if (alive) setState('error')
      }
    })()
    return () => {
      alive = false
    }
  }, [portalId, user, wantDraft])

  const content = useMemo(() => (rawContent ? visibleContent(rawContent) : null), [rawContent])
  const bank = useMemo(
    () => (content ? extractPortalMcqs(content, sd?.scores || {}, sd?.attempts || {}) : null),
    [content, sd]
  )

  // Initialize first available unit/chapter if none specified
  useEffect(() => {
    if (!bank || bank.units.length === 0) return
    const reqUnit = params.get('unit')
    const reqCh = params.get('chapter')
    if (reqCh) {
      const foundUnit = bank.units.find((u) => u.chapters.some((c) => c.id === reqCh))
      if (foundUnit) {
        setSelectedUnitId(foundUnit.id)
        setSelectedChapterId(reqCh)
        setOpenUnits((prev) => ({ ...prev, [foundUnit.id]: true }))
        return
      }
    }
    if (reqUnit && bank.units.some((u) => u.id === reqUnit)) {
      setSelectedUnitId(reqUnit)
      setSelectedChapterId('')
      setOpenUnits((prev) => ({ ...prev, [reqUnit]: true }))
      return
    }
    if (selectedUnitId === 'all' && !selectedChapterId) {
      const firstUnit = bank.units[0]
      setSelectedUnitId(firstUnit.id)
      setSelectedChapterId(firstUnit.chapters[0]?.id || '')
      setOpenUnits((prev) => ({ ...prev, [firstUnit.id]: true }))
    }
  }, [bank]) // eslint-disable-line react-hooks/exhaustive-deps

  const activeUnit = useMemo(
    () => bank?.units.find((u) => u.id === selectedUnitId) || null,
    [bank, selectedUnitId]
  )
  const activeChapter = useMemo(
    () => activeUnit?.chapters.find((c) => c.id === selectedChapterId) || null,
    [activeUnit, selectedChapterId]
  )

  const scopeBlocks = useMemo(() => {
    if (activeChapter) return activeChapter.blocks
    if (activeUnit) return activeUnit.chapters.flatMap((c) => c.blocks.map((b) => ({ ...b, chapterTitle: c.title })))
    return bank?.units.flatMap((u) => u.chapters.flatMap((c) => c.blocks.map((b) => ({ ...b, chapterTitle: `${u.title} · ${c.title}` })))) || []
  }, [activeChapter, activeUnit, bank])

  const scopeQuestions = useMemo(() => {
    if (activeChapter) return activeChapter.questions
    if (activeUnit) return activeUnit.questions
    return bank?.allQuestions || []
  }, [activeChapter, activeUnit, bank])

  const scopeTitle = activeChapter
    ? activeChapter.title
    : activeUnit
    ? `${activeUnit.title} — All Chapters`
    : 'All Units & Chapters'

  const scopeEyebrow = activeChapter
    ? `Unit ${activeUnit.unitIndex + 1} · ${activeUnit.title}`
    : activeUnit
    ? `Unit ${activeUnit.unitIndex + 1}`
    : 'Complete Course MCQ Bank'

  const hasOdia = useMemo(() => hasOdiaContent(scopeQuestions), [scopeQuestions])

  const filteredQuestions = useMemo(
    () => filterMcqQuestions(scopeQuestions, { query: search, difficulty, blockId: selectedSetId }),
    [scopeQuestions, search, difficulty, selectedSetId]
  )

  const selectScope = (unitId, chapterId = '') => {
    setSelectedUnitId(unitId)
    setSelectedChapterId(chapterId)
    setSelectedSetId('all')
    if (unitId !== 'all') setOpenUnits((prev) => ({ ...prev, [unitId]: true }))
    const next = new URLSearchParams(params)
    if (unitId === 'all') next.delete('unit')
    else next.set('unit', unitId)
    if (chapterId) next.set('chapter', chapterId)
    else next.delete('chapter')
    setParams(next, { replace: true })
    if (typeof window !== 'undefined' && window.innerWidth < 992) {
      setDrawerOpen(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const switchMode = (nextMode) => {
    setMode(nextMode)
    const next = new URLSearchParams(params)
    next.set('tab', nextMode)
    setParams(next, { replace: true })
  }

  const openRealBlockExam = (blk) => {
    setActiveExamBlock({ ...blk.rawBlock, isRealBlock: true })
    setExamModalOpen(true)
  }

  const openCombinedExam = (questionsToUse, customTitle) => {
    if (!questionsToUse?.length) return
    const combined = buildCombinedExamBlock({
      id: `mcqb_${activeChapter?.id || activeUnit?.id || portalId}`,
      title: customTitle || `${scopeTitle} — Practice Exam`,
      description: `Combined exam with ${questionsToUse.length} MCQs from ${scopeTitle}.`,
      questions: questionsToUse,
      settings: {
        randomizeQuestions: examShuffle,
        timeLimitOn: examTimerOn,
        timeLimit: Math.max(5, Math.ceil(questionsToUse.length * 1)),
        negativeMarking: examNegOn,
        negativeValue: 0.25,
      },
    })
    setActiveExamBlock({ ...combined, isRealBlock: false })
    setExamModalOpen(true)
  }

  const handleExamSubmit = useCallback(
    (block, r) => {
      if (!block?.isRealBlock) {
        toast(`Practice exam submitted — ${r.score}/${r.total} (${r.percent}%)`)
        return
      }
      setSd((prev) => {
        if (!prev) return prev
        const next = {
          ...prev,
          completed: { ...prev.completed, [block.id]: true },
          attempts: { ...prev.attempts, [block.id]: (prev.attempts?.[block.id] || 0) + 1 },
          scores: {
            ...prev.scores,
            [block.id]: {
              score: r.score,
              total: r.total,
              percent: r.percent,
              at: r.at,
              correct: r.correct,
              wrong: r.wrong,
              skipped: r.skipped,
              passed: !!r.passed,
              timeTaken: r.timeTaken || 0,
            },
          },
        }
        if (!isDraft) {
          saveStudentData(next).catch((e) => console.warn(e))
          if (content && portal && user) {
            syncEnrollmentProgress(user, portal, {
              pct: overallProgress(content, next.completed).pct,
              avgScore: averageScore(next.scores),
            })
          }
        }
        return next
      })
      toast(`Exam submitted — ${r.score}/${r.total} (${r.percent}%)`)
      if (!isDraft && portal?.notifyExamSubmit && portal.ownerId) {
        sendNotification({
          recipientUid: portal.ownerId,
          kind: 'exam',
          title: 'Exam submitted',
          body: `${user.name || 'A student'} scored ${r.percent}% in "${block.data?.title || 'an exam'}" · ${portal.name}`,
          link: '/admin/reports',
          portalId: portal.id,
          actor: user,
        })
      }
    },
    [content, isDraft, portal, toast, user]
  )

  const onNav = (k) => {
    if (k === 'home' || k === 'courses') navigate('/learn')
    else if (k === 'practice' || k === 'mock') switchMode('exam')
    else if (k === 'progress') navigate('/learn?tab=progress')
    else if (k === 'bookmarks' || k === 'notes') navigate('/learn?tab=bookmarks')
  }

  if (state === 'loading') {
    return (
      <div className="st-shell">
        <PageLoader />
      </div>
    )
  }

  if (state !== 'ready') {
    return (
      <div className="st-shell">
        <StudentHeader active="practice" onNav={onNav} user={user} />
        <div className="st-center-msg">
          <LuCircleAlert className="fs-1 text-warning" />
          <h2 className="h5">{portal?.name || 'MCQ Bank'}</h2>
          <p>{state === 'empty' ? 'No published content yet.' : 'Could not load MCQs for this course.'}</p>
          <Link className="btn ui-btn ui-btn-primary" to={isStaffRole(user?.role) ? '/admin/portals' : '/learn'}>
            {isStaffRole(user?.role) ? 'Back to Portals' : 'My Courses'}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="st-shell">
      <StudentHeader
        title={portal.name}
        subtitle="MCQ Bank · Study & Exam"
        logo={portal.coverUrl}
        active="practice"
        onNav={onNav}
        user={user}
      />

      <main className="st-home container-xl mcqb-page">
        <div className="mcqb-hero">
          <div className="mcqb-hero-left">
            <div className="d-flex flex-wrap gap-3 align-items-center">
              <button
                type="button"
                className="mcqb-back"
                onClick={() => navigate(`/learn/${portalId}${selectedChapterId ? `/${selectedChapterId}` : ''}${isDraft ? '?draft=1' : ''}`)}
              >
                <LuArrowLeft /> Back to Lessons
              </button>
              <button type="button" className="mcqb-back" onClick={() => navigate('/mcqs')}>
                All MCQ Courses
              </button>
              {isStaffRole(user?.role) && (
                <button type="button" className="mcqb-back" onClick={() => navigate(`/admin/builder/${portalId}`)}>
                  Edit in Builder
                </button>
              )}
            </div>
            <h1>{portal.name} — MCQ Bank</h1>
            <p className="mcqb-hero-sub">
              {isDraft ? 'Draft preview · ' : ''}Read every unit &amp; chapter MCQ with answer &amp; explanation, then switch to Exam Mode to test yourself.
            </p>
          </div>
          <div className="mcqb-stats">
            <span className="mcqb-stat-pill">
              <LuLayers /> <strong>{bank.totalUnits}</strong> {bank.totalUnits === 1 ? 'Unit' : 'Units'}
            </span>
            <span className="mcqb-stat-pill">
              <LuBookOpen /> <strong>{bank.totalChapters}</strong> {bank.totalChapters === 1 ? 'Chapter' : 'Chapters'}
            </span>
            <span className="mcqb-stat-pill">
              <LuTarget /> <strong>{bank.totalQuestions}</strong> MCQs
            </span>
          </div>
        </div>

        {bank.totalQuestions === 0 ? (
          <div className="st-empty">
            <LuTarget />
            <b>No MCQs found in this course yet</b>
            <span>Add MCQ blocks in the Builder to see them organized here unit-wise and chapter-wise.</span>
          </div>
        ) : (
          <div className="mcqb-layout">
            {/* Mobile Drawer Scrim */}
            <div
              className={`mcqb-scrim ${drawerOpen ? 'show' : ''}`}
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />

            {/* Unit / Chapter Navigation Sidebar (Sticky on Desktop, Slide-in Drawer on Mobile) */}
            <aside className={`mcqb-sidebar ${drawerOpen ? 'open' : ''}`} aria-label="Units and chapters">
              <div className="mcqb-side-head">
                <span className="d-inline-flex align-items-center gap-2">
                  <LuListTree /> Units &amp; Chapters
                </span>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className={`mcqb-chip-btn ${selectedUnitId === 'all' ? 'on' : ''}`}
                    style={{ padding: '4px 9px', fontSize: '0.74rem' }}
                    onClick={() => selectScope('all', '')}
                  >
                    All ({bank.totalQuestions})
                  </button>
                  <button
                    type="button"
                    className="mcqb-drawer-close d-lg-none"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Close units and chapters"
                  >
                    <LuX />
                  </button>
                </div>
              </div>
              <ul className="mcqb-tree">
                {bank.units.map((u) => {
                  const isOpen = !!openUnits[u.id]
                  const isUnitSelected = selectedUnitId === u.id && !selectedChapterId
                  return (
                    <li key={u.id} className="mcqb-unit-box">
                      <button
                        type="button"
                        className={`mcqb-unit-btn ${isUnitSelected ? 'active' : ''}`}
                        onClick={() => {
                          const willOpen = !openUnits[u.id]
                          setOpenUnits((prev) => ({ ...prev, [u.id]: willOpen }))
                          if (typeof window !== 'undefined' && window.innerWidth >= 992) {
                            selectScope(u.id, '')
                          }
                        }}
                        aria-expanded={isOpen}
                      >
                        <span className="mcqb-unit-dot" style={{ '--u-c': u.color }} />
                        <span className="mcqb-unit-title">
                          <small>Unit {u.unitIndex + 1}</small>
                          <b title={u.title}>{u.title}</b>
                        </span>
                        <span className="mcqb-count">{u.totalQuestions}</span>
                        {isOpen ? <LuChevronDown /> : <LuChevronRight />}
                      </button>
                      {isOpen && (
                        <ul className="mcqb-ch-list">
                          {u.chapters.map((c) => {
                            const isChSelected = selectedChapterId === c.id
                            const attemptedCount = c.blocks.filter((b) => !!b.lastScore).length
                            return (
                              <li key={c.id}>
                                <button
                                  type="button"
                                  className={`mcqb-ch-btn ${isChSelected ? 'active' : ''}`}
                                  onClick={() => selectScope(u.id, c.id)}
                                >
                                  <span className="mcqb-ch-name" title={c.title}>
                                    {attemptedCount === c.blocks.length && c.blocks.length > 0 ? (
                                      <LuCircleCheck className="text-success me-1" />
                                    ) : null}
                                    {c.title}
                                  </span>
                                  <span className="mcqb-count">{c.totalQuestions}</span>
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            </aside>

            {/* Main Study & Exam Workspace */}
            <section className="mcqb-main">
              <div className="mcqb-scope-card">
                {/* Mobile-only compact Unit/Chapter switcher button (no long scrolling!) */}
                <button
                  type="button"
                  className="mcqb-mobile-picker d-lg-none"
                  onClick={() => setDrawerOpen(true)}
                >
                  <span className="mcqb-mobile-picker-left">
                    <LuListTree />
                    <span className="min-w-0">
                      <small>{scopeEyebrow}</small>
                      <b>{scopeTitle}</b>
                    </span>
                  </span>
                  <span className="mcqb-mobile-picker-btn">Change</span>
                </button>

                <div className="mcqb-scope-top">
                  <div className="min-w-0">
                    <div className="mcqb-scope-eyebrow">{scopeEyebrow}</div>
                    <h2 className="mcqb-scope-title">{scopeTitle}</h2>
                  </div>
                  <div className="mcqb-stats">
                    <span className="mcqb-stat-pill">
                      <strong>{scopeQuestions.length}</strong> Questions
                    </span>
                    <span className="mcqb-stat-pill">
                      <strong>{scopeBlocks.length}</strong> {scopeBlocks.length === 1 ? 'Set' : 'Sets'}
                    </span>
                  </div>
                </div>

                {/* Two Main Tabs: Study (Readable with Answers) | Exam Mode */}
                <div className="mcqb-mode-tabs" role="tablist" aria-label="MCQ Mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'study'}
                    className={`mcqb-mode-tab ${mode === 'study' ? 'active' : ''}`}
                    onClick={() => switchMode('study')}
                  >
                    <LuBookOpen /> Study &amp; Answers
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'exam'}
                    className={`mcqb-mode-tab ${mode === 'exam' ? 'active' : ''}`}
                    onClick={() => switchMode('exam')}
                  >
                    <LuClipboardList /> Exam Mode
                  </button>
                </div>

                {mode === 'study' && (
                  <div className="mcqb-controls">
                    <div className="mcqb-search">
                      <LuSearch />
                      <input
                        type="text"
                        placeholder="Search questions or explanations…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <select
                      className="mcqb-select"
                      aria-label="Filter by difficulty"
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value)}
                    >
                      <option value="all">All Levels</option>
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                    </select>
                    {scopeBlocks.length > 1 && (
                      <select
                        className="mcqb-select"
                        aria-label="Filter by MCQ set"
                        value={selectedSetId}
                        onChange={(e) => setSelectedSetId(e.target.value)}
                      >
                        <option value="all">All Sets ({scopeBlocks.length})</option>
                        {scopeBlocks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.title} ({b.questionCount})
                          </option>
                        ))}
                      </select>
                    )}
                    {hasOdia && (
                      <select
                        className="mcqb-select"
                        aria-label="Language display"
                        value={lang}
                        onChange={(e) => setLang(e.target.value)}
                      >
                        <option value="both">EN + ଓଡ଼ିଆ</option>
                        <option value="en">English Only</option>
                        <option value="od">ଓଡ଼ିଆ Only</option>
                      </select>
                    )}
                    <button
                      type="button"
                      className={`mcqb-chip-btn ${showAnswers ? 'on' : ''}`}
                      onClick={() => setShowAnswers((v) => !v)}
                    >
                      {showAnswers ? <LuEye /> : <LuEyeOff />} {showAnswers ? 'Answers On' : 'Answers Hidden'}
                    </button>
                    <button
                      type="button"
                      className={`mcqb-chip-btn ${showExplanations ? 'on' : ''}`}
                      onClick={() => {
                        setShowExplanations((v) => !v)
                        setOpenCardExp({})
                      }}
                    >
                      {showExplanations ? <LuEye /> : <LuEyeOff />} {showExplanations ? 'Explanations On' : 'Show Explanations'}
                    </button>
                  </div>
                )}
              </div>

              {/* TAB 1: Study Mode (Readable MCQs with Answers & Explanations) */}
              {mode === 'study' ? (
                <>
                  {filteredQuestions.length === 0 ? (
                    <div className="st-empty">
                      <LuSearch />
                      <b>No matching questions</b>
                      <span>Try clearing your search or changing the filters above.</span>
                    </div>
                  ) : (
                    <div className="mcqb-q-list">
                      {filteredQuestions.map((item, idx) => {
                        const correctSet = new Set(correctIndicesOf(item))
                        const diffClass = String(item.difficulty || '').toLowerCase()
                        const showEn = lang !== 'od' || !item.odiaQuestion
                        const showOd = (lang === 'both' || lang === 'od') && !!String(item.odiaQuestion || '').trim()
                        const hasOverallExp =
                          String(item.explanation || '').trim() !== '' ||
                          String(item.odiaExplanation || '').trim() !== ''
                        const hasAnyOptExp =
                          (Array.isArray(item.optionExplanations) && item.optionExplanations.some((e) => String(e || '').trim() !== '')) ||
                          (Array.isArray(item.odiaOptionExplanations) && item.odiaOptionExplanations.some((e) => String(e || '').trim() !== ''))
                        const hasAnyExp = hasOverallExp || hasAnyOptExp
                        const isExpOpen = showExplanations || !!openCardExp[item.bankKey]
                        const toggleCardExp = () =>
                          setOpenCardExp((prev) => ({ ...prev, [item.bankKey]: !prev[item.bankKey] }))

                        return (
                          <article key={item.bankKey} className="mcqb-q-card">
                            <div className="mcqb-q-head">
                              <div className="d-flex align-items-center gap-2 flex-wrap">
                                <span className="mcqb-q-num">Q{idx + 1}</span>
                                {item.type === 'multiple' && (
                                  <span className="mcqb-tag">Multiple</span>
                                )}
                                {item.difficulty && (
                                  <span className={`mcqb-tag ${diffClass}`}>{item.difficulty}</span>
                                )}
                                {item.subject && <span className="mcqb-tag mcqb-tag-subj">{item.subject}</span>}
                              </div>
                              {scopeBlocks.length > 1 && (
                                <span className="mcqb-q-set" title={item.sourceBlockTitle}>
                                  {item.sourceBlockTitle}
                                </span>
                              )}
                            </div>

                            {showEn && (
                              <div className="mcqb-q-text">
                                <RichHtml value={item.question} />
                              </div>
                            )}
                            {showOd && (
                              <div className="mcqb-q-odia">
                                <RichHtml value={item.odiaQuestion} />
                              </div>
                            )}
                            {item.image && <img src={item.image} alt="" className="mcqb-q-img" loading="lazy" />}

                            <div className="mcqb-opts">
                              {item.options.map((optText, oi) => {
                                const isAns = showAnswers && correctSet.has(oi)
                                const odOpt = item.odiaOptions?.[oi] || ''
                                const enOptExp = item.optionExplanations?.[oi] || ''
                                const odOptExp = item.odiaOptionExplanations?.[oi] || ''
                                const showOptExp =
                                  showAnswers && isExpOpen && (enOptExp.trim() || odOptExp.trim())
                                return (
                                  <div key={oi} className={`mcqb-opt ${isAns ? 'correct' : ''}`}>
                                    <span className="mcqb-opt-letter">
                                      {isAns ? <LuCheck /> : LETTERS[oi] || oi + 1}
                                    </span>
                                    <div className="mcqb-opt-content">
                                      {(lang !== 'od' || !odOpt) && <RichHtml value={optText} />}
                                      {(lang === 'both' || lang === 'od') && odOpt && (
                                        <span className="mcqb-opt-odia">
                                          <RichHtml value={odOpt} />
                                        </span>
                                      )}
                                      {showOptExp && (
                                        <div className="mcqb-opt-exp">
                                          {(lang !== 'od' || !odOptExp) && enOptExp && (
                                            <div>
                                              <RichHtml value={enOptExp} />
                                            </div>
                                          )}
                                          {(lang === 'both' || lang === 'od') && odOptExp && (
                                            <div>
                                              <RichHtml value={odOptExp} />
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>

                            {showAnswers && (correctSet.size > 0 || (isExpOpen && hasOverallExp)) && (
                              <div className="mcqb-exp-box">
                                <div className="mcqb-exp-head">
                                  <div className="mcqb-exp-label">
                                    <LuCircleCheck className="flex-shrink-0 mt-1" />
                                    <span>
                                      <strong>Correct Answer:</strong>{' '}
                                      {Array.from(correctSet)
                                        .map((ci) => {
                                          const letter = LETTERS[ci] || ci + 1
                                          const optEn = String(item.options?.[ci] || '').replace(/<[^>]*>/g, '').trim()
                                          const optOd = String(item.odiaOptions?.[ci] || '').replace(/<[^>]*>/g, '').trim()
                                          if (lang === 'od' && optOd) return `${letter}) ${optOd}`
                                          if (lang === 'en' && optEn) return `${letter}) ${optEn}`
                                          if (optEn && optOd) return `${letter}) ${optEn} (${optOd})`
                                          return optEn ? `${letter}) ${optEn}` : letter
                                        })
                                        .join(', ')}
                                    </span>
                                  </div>
                                  {hasAnyExp && !showExplanations && (
                                    <button
                                      type="button"
                                      className={`mcqb-exp-toggle ${isExpOpen ? 'on' : ''}`}
                                      onClick={toggleCardExp}
                                    >
                                      {isExpOpen ? <LuEyeOff /> : <LuEye />}
                                      {isExpOpen ? 'Hide Explanation' : 'View Explanation'}
                                    </button>
                                  )}
                                </div>
                                {isExpOpen && hasOverallExp && (
                                  <div className="mcqb-exp-body">
                                    {(lang !== 'od' || !item.odiaExplanation) && item.explanation && (
                                      <div>
                                        <RichHtml value={item.explanation} />
                                      </div>
                                    )}
                                    {(lang === 'both' || lang === 'od') && item.odiaExplanation && (
                                      <div className="mt-1">
                                        <RichHtml value={item.odiaExplanation} />
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </article>
                        )
                      })}
                    </div>
                  )}

                  {filteredQuestions.length > 0 && (
                    <div className="mcqb-ready-bar">
                      <div>
                        <b className="d-block">Finished reading these {filteredQuestions.length} MCQs?</b>
                        <small className="text-soft">
                          Test yourself in Exam Mode with the exact same unit &amp; chapter questions.
                        </small>
                      </div>
                      <button
                        type="button"
                        className="btn ui-btn ui-btn-primary"
                        onClick={() => switchMode('exam')}
                      >
                        <LuFlag /> Go to Exam Mode
                      </button>
                    </div>
                  )}
                </>
              ) : (
                /* TAB 2: Exam Mode */
                <>
                  <div className="mcqb-exam-hero">
                    <div>
                      <span className="mcqb-scope-eyebrow">Practice Exam</span>
                      <h3 className="h5 fw-bold mb-1 mt-1">{scopeTitle}</h3>
                      <p className="mb-0 text-soft small">
                        Take a complete exam on all <b>{scopeQuestions.length}</b> MCQs in this selection with timer, question palette, and instant score analysis.
                      </p>
                    </div>
                    <div className="mcqb-exam-opts">
                      <label className="d-inline-flex align-items-center gap-2 small mb-0">
                        <input
                          type="checkbox"
                          className="form-check-input mt-0"
                          checked={examTimerOn}
                          onChange={(e) => setExamTimerOn(e.target.checked)}
                        />
                        Timer ({Math.max(5, Math.ceil(scopeQuestions.length * 1))} min)
                      </label>
                      <label className="d-inline-flex align-items-center gap-2 small mb-0">
                        <input
                          type="checkbox"
                          className="form-check-input mt-0"
                          checked={examShuffle}
                          onChange={(e) => setExamShuffle(e.target.checked)}
                        />
                        Shuffle Questions
                      </label>
                      <label className="d-inline-flex align-items-center gap-2 small mb-0">
                        <input
                          type="checkbox"
                          className="form-check-input mt-0"
                          checked={examNegOn}
                          onChange={(e) => setExamNegOn(e.target.checked)}
                        />
                        Negative Marking (-0.25)
                      </label>
                      <button
                        type="button"
                        className="btn ui-btn ui-btn-primary ms-auto"
                        onClick={() => openCombinedExam(scopeQuestions, `${scopeTitle} — Full Exam`)}
                      >
                        <LuFlag /> Start Full Exam ({scopeQuestions.length} Qs)
                      </button>
                    </div>
                  </div>

                  <div className="mcqb-exam-grid">
                    {scopeBlocks.map((blk, i) => (
                      <div key={blk.id} className="mcqb-exam-card">
                        <div className="d-flex justify-content-between align-items-start gap-2">
                          <span className="mcqb-tag">Set {i + 1}</span>
                          <span className="mcqb-count">{blk.questionCount} Qs</span>
                        </div>
                        <h3>{blk.title}</h3>
                        <small>
                          {blk.chapterTitle ? `${blk.chapterTitle} · ` : ''}
                          {blk.settings?.timeLimitOn ? (
                            <>
                              <LuClock className="me-1" />
                              {blk.settings.timeLimit} min
                            </>
                          ) : (
                            'No time limit'
                          )}
                          {blk.settings?.negativeMarking
                            ? ` · -${blk.settings.negativeValue || 0.25} negative`
                            : ''}
                        </small>
                        {blk.lastScore && (
                          <span className="mcqb-score-badge">
                            <LuTrophy /> Best/Last: {blk.lastScore.score}/{blk.lastScore.total} ({blk.lastScore.percent}%)
                          </span>
                        )}
                        <div className="d-flex gap-2 mt-auto pt-2">
                          <button
                            type="button"
                            className="btn ui-btn ui-btn-primary btn-sm flex-grow-1"
                            onClick={() => openRealBlockExam(blk)}
                          >
                            <LuFlag /> Take Exam
                          </button>
                          <button
                            type="button"
                            className="btn ui-btn ui-btn-secondary btn-sm"
                            onClick={() => {
                              setSelectedSetId(blk.id)
                              switchMode('study')
                            }}
                          >
                            <LuBookOpen /> Read
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </main>

      <McqExamModal
        show={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        block={activeExamBlock}
        chapter={activeChapter ? { id: activeChapter.id, title: activeChapter.title } : { title: scopeTitle }}
        portal={portal}
        attemptsUsed={activeExamBlock?.isRealBlock ? sd?.attempts?.[activeExamBlock.id] || 0 : 0}
        onSubmit={handleExamSubmit}
      />
    </div>
  )
}

export default function McqBankPage() {
  const { portalId } = useParams()
  const { user, loading } = useAuth()

  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/" replace />

  if (portalId) return <PortalMcqBankView portalId={portalId} user={user} />
  return <McqDirectoryView user={user} />
}
