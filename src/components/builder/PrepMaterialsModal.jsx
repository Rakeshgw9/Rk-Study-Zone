import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  LuBookOpen,
  LuCheck,
  LuChevronDown,
  LuChevronUp,
  LuCircleAlert,
  LuClock,
  LuCopy,
  LuEye,
  LuEyeOff,
  LuNotebookPen,
  LuPencil,
  LuPlus,
  LuSave,
  LuSearch,
  LuTrash2,
  LuX,
} from 'react-icons/lu'
import Modal from '../Modal'
import { useToast } from '../Toast'
import { useConfirm } from '../ui/Confirm'
import {
  MATERIAL_TYPES,
  extractSubjects,
  filterAndGroupMaterials,
  formatMaterialTimestamp,
  validatePrepMaterial,
} from '../../lib/prepMaterials'
import {
  deletePrepMaterial,
  listPrepMaterials,
  savePrepMaterial,
} from '../../services/prepMaterialsService'

const NEW_SUBJECT_OPT = '__new__'

const EMPTY_FORM = {
  id: null,
  createdAt: null,
  heading: '',
  subjectMode: 'new', // 'existing' | 'new'
  subjectSelect: '',
  subjectCustom: '',
  materialType: 'Note',
  content: '',
}

async function copyTextToClipboard(text) {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return true
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(ta)
  if (!ok) throw new Error('Copy failed')
  return true
}

function typeBadgeClass(materialType) {
  switch (materialType) {
    case 'JSON Guide': return 'is-json'
    case 'Reference': return 'is-ref'
    case 'Other': return 'is-other'
    default: return 'is-note'
  }
}

/**
 * Admin-only "Prep Materials" Vault modal inside Portal Builder.
 * Stores notes, JSON guides, and references grouped by Subject in Firestore
 * (`portalMaterials/{portalId}/items`) separate from student-facing chapter blocks.
 */
export default function PrepMaterialsModal({ show, onClose, portalId, portalName, user }) {
  const toast = useToast()
  const confirm = useConfirm()

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')

  const [subjectFilter, setSubjectFilter] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedIds, setExpandedIds] = useState({})
  const [copiedId, setCopiedId] = useState(null)

  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const loadAll = useCallback(async () => {
    if (!portalId) return
    setLoading(true)
    setLoadError('')
    try {
      const list = await listPrepMaterials(portalId)
      setItems(list)
    } catch (e) {
      console.error(e)
      setLoadError(e.message || 'Could not load prep materials.')
    } finally {
      setLoading(false)
    }
  }, [portalId])

  useEffect(() => {
    if (!show) return
    setFormOpen(false)
    setForm(EMPTY_FORM)
    setFormError('')
    setExpandedIds({})
    loadAll()
  }, [show, loadAll])

  const subjects = useMemo(() => extractSubjects(items), [items])

  const subjectCounts = useMemo(() => {
    const map = new Map()
    for (const item of items) {
      const key = String(item.subject || '').trim().toLowerCase()
      if (!key) continue
      map.set(key, (map.get(key) || 0) + 1)
    }
    return map
  }, [items])

  const grouped = useMemo(
    () => filterAndGroupMaterials(items, { subject: subjectFilter, query: searchQuery }),
    [items, subjectFilter, searchQuery]
  )

  const openAddForm = () => {
    const defaultExisting =
      subjectFilter !== 'ALL' && subjects.some((s) => s.toLowerCase() === subjectFilter.toLowerCase())
        ? subjects.find((s) => s.toLowerCase() === subjectFilter.toLowerCase())
        : subjects[0] || ''

    setForm({
      ...EMPTY_FORM,
      subjectMode: subjects.length > 0 ? 'existing' : 'new',
      subjectSelect: defaultExisting,
      subjectCustom: '',
    })
    setFormError('')
    setFormOpen(true)
  }

  const openEditForm = (item) => {
    const match = subjects.find((s) => s.toLowerCase() === String(item.subject || '').trim().toLowerCase())
    setForm({
      id: item.id,
      createdAt: item.createdAt,
      heading: item.heading || '',
      subjectMode: match ? 'existing' : 'new',
      subjectSelect: match || NEW_SUBJECT_OPT,
      subjectCustom: match ? '' : (item.subject || ''),
      materialType: item.materialType || 'Note',
      content: item.content || '',
    })
    setFormError('')
    setFormOpen(true)
  }

  const closeForm = () => {
    setFormOpen(false)
    setForm(EMPTY_FORM)
    setFormError('')
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const resolvedSubject =
      form.subjectMode === 'existing' && form.subjectSelect && form.subjectSelect !== NEW_SUBJECT_OPT
        ? form.subjectSelect
        : form.subjectCustom

    const check = validatePrepMaterial({
      heading: form.heading,
      subject: resolvedSubject,
      materialType: form.materialType,
      content: form.content,
    })

    if (!check.ok) {
      setFormError(check.error)
      return
    }

    setSaving(true)
    setFormError('')
    try {
      const saved = await savePrepMaterial(
        portalId,
        {
          id: form.id,
          createdAt: form.createdAt,
          ...check.value,
        },
        user
      )
      setItems((prev) => {
        const idx = prev.findIndex((x) => x.id === saved.id)
        const next = idx >= 0 ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev]
        return next.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      })
      toast(form.id ? 'Prep material updated' : 'Prep material saved')
      closeForm()
    } catch (err) {
      console.error(err)
      setFormError(err.message || 'Could not save prep material.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (item) => {
    const ok = await confirm({
      title: 'Delete prep material?',
      message: `Remove "${item.heading}" from ${item.subject}? This cannot be undone.`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      danger: true,
    })
    if (!ok) return
    try {
      await deletePrepMaterial(portalId, item.id)
      setItems((prev) => prev.filter((x) => x.id !== item.id))
      setExpandedIds((prev) => {
        const next = { ...prev }
        delete next[item.id]
        return next
      })
      toast('Prep material deleted')
    } catch (err) {
      console.error(err)
      toast(err.message || 'Could not delete prep material', 'error')
    }
  }

  const handleCopy = async (item) => {
    try {
      await copyTextToClipboard(item.content || '')
      setCopiedId(item.id)
      toast('Content copied to clipboard')
      setTimeout(() => {
        setCopiedId((cur) => (cur === item.id ? null : cur))
      }, 1800)
    } catch {
      toast('Could not copy content', 'error')
    }
  }

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <Modal show={show} onClose={onClose} className="ui-modal ui-modal-xl prep-modal" labelledBy="prep-title">
      <div className="ui-modal-head prep-head">
        <span className="ui-modal-icon purple"><LuNotebookPen /></span>
        <div className="flex-grow-1 min-w-0">
          <h2 id="prep-title">Prep Materials</h2>
          <p className="text-truncate">
            Admin-only vault for {portalName || 'this portal'} · {items.length} {items.length === 1 ? 'item' : 'items'}
          </p>
        </div>
        {!formOpen && (
          <button type="button" className="btn ui-btn ui-btn-primary btn-sm prep-add-btn" onClick={openAddForm}>
            <LuPlus /> <span>Add Material</span>
          </button>
        )}
        <button type="button" className="ui-x" onClick={onClose} aria-label="Close"><LuX /></button>
      </div>

      <div className="ui-modal-body prep-body">
        {formOpen && (
          <form className="prep-form" onSubmit={handleSave}>
            <div className="prep-form-head">
              <strong>{form.id ? 'Edit Prep Material' : 'Add Prep Material'}</strong>
              <button type="button" className="btn ui-btn ui-btn-ghost btn-sm" onClick={closeForm} disabled={saving}>
                <LuX /> Cancel
              </button>
            </div>

            {formError && (
              <div className="prep-alert" role="alert">
                <LuCircleAlert aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <div className="prep-form-grid">
              <div className="prep-field">
                <label className="ui-label" htmlFor="prep-heading">Heading / Title *</label>
                <input
                  id="prep-heading"
                  type="text"
                  className="ui-input"
                  placeholder="e.g. Unit 2 Reasoning JSON Guide"
                  value={form.heading}
                  onChange={(e) => setForm((f) => ({ ...f, heading: e.target.value }))}
                  disabled={saving}
                  autoFocus
                />
              </div>

              <div className="prep-field">
                <label className="ui-label" htmlFor="prep-type">Material Type</label>
                <select
                  id="prep-type"
                  className="ui-input"
                  value={form.materialType}
                  onChange={(e) => setForm((f) => ({ ...f, materialType: e.target.value }))}
                  disabled={saving}
                >
                  {MATERIAL_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="prep-field">
              <label className="ui-label" htmlFor="prep-subject-select">Subject *</label>
              <div className="prep-subject-row">
                {subjects.length > 0 && (
                  <select
                    id="prep-subject-select"
                    className="ui-input"
                    value={form.subjectMode === 'new' ? NEW_SUBJECT_OPT : form.subjectSelect}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val === NEW_SUBJECT_OPT) {
                        setForm((f) => ({ ...f, subjectMode: 'new', subjectSelect: NEW_SUBJECT_OPT }))
                      } else {
                        setForm((f) => ({ ...f, subjectMode: 'existing', subjectSelect: val, subjectCustom: '' }))
                      }
                    }}
                    disabled={saving}
                  >
                    {subjects.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                    <option value={NEW_SUBJECT_OPT}>+ New subject...</option>
                  </select>
                )}

                {(subjects.length === 0 || form.subjectMode === 'new') && (
                  <input
                    id={subjects.length === 0 ? 'prep-subject-select' : 'prep-subject-custom'}
                    type="text"
                    className="ui-input"
                    placeholder="Type subject name (e.g. Computer Fundamentals)"
                    value={form.subjectCustom}
                    onChange={(e) => setForm((f) => ({ ...f, subjectCustom: e.target.value }))}
                    disabled={saving}
                  />
                )}
              </div>
            </div>

            <div className="prep-field">
              <div className="prep-label-row">
                <label className="ui-label mb-0" htmlFor="prep-content">Content</label>
                <small className="prep-char-count">{form.content.length.toLocaleString()} chars</small>
              </div>
              <textarea
                id="prep-content"
                className="ui-input prep-textarea"
                rows={7}
                placeholder="Paste notes, JSON guides, outlines, prompts, or reference text..."
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                disabled={saving}
              />
            </div>

            <div className="prep-form-actions">
              <button type="button" className="btn ui-btn ui-btn-secondary" onClick={closeForm} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn ui-btn ui-btn-primary" disabled={saving}>
                <LuSave /> {saving ? 'Saving...' : (form.id ? 'Update Material' : 'Save Material')}
              </button>
            </div>
          </form>
        )}

        <div className="prep-toolbar">
          <div className="prep-search">
            <LuSearch aria-hidden="true" />
            <input
              type="search"
              className="ui-input"
              placeholder="Search by heading or content..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search prep materials"
            />
            {searchQuery && (
              <button
                type="button"
                className="prep-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <LuX />
              </button>
            )}
          </div>

          <select
            className="ui-input prep-filter"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
          >
            <option value="ALL">All Subjects ({items.length})</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s} ({subjectCounts.get(s.toLowerCase()) || 0})
              </option>
            ))}
          </select>
        </div>

        {loading && (
          <div className="prep-state">
            <span className="spinner-border text-info" />
            <p className="mb-0">Loading prep materials...</p>
          </div>
        )}

        {!loading && loadError && (
          <div className="prep-alert" role="alert">
            <LuCircleAlert aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {!loading && !loadError && items.length === 0 && (
          <div className="prep-empty">
            <LuNotebookPen aria-hidden="true" />
            <h3>No prep materials saved yet</h3>
            <p>Store your notes, JSON guides, and course references by Subject. Everything here stays private to admins and syncs across devices.</p>
            {!formOpen && (
              <button type="button" className="btn ui-btn ui-btn-primary" onClick={openAddForm}>
                <LuPlus /> Add First Material
              </button>
            )}
          </div>
        )}

        {!loading && !loadError && items.length > 0 && grouped.length === 0 && (
          <div className="prep-empty">
            <LuSearch aria-hidden="true" />
            <h3>No matching materials</h3>
            <p>Try clearing your search or switching the subject filter.</p>
          </div>
        )}

        {!loading && !loadError && grouped.length > 0 && (
          <div className="prep-groups">
            {grouped.map((group) => (
              <section key={group.subject} className="prep-group">
                <div className="prep-group-head">
                  <LuBookOpen aria-hidden="true" />
                  <h3>{group.subject}</h3>
                  <span className="prep-group-count">{group.items.length}</span>
                </div>

                <div className="prep-list">
                  {group.items.map((item) => {
                    const isOpen = !!expandedIds[item.id]
                    const isCopied = copiedId === item.id
                    return (
                      <article key={item.id} className={`prep-item ${isOpen ? 'is-open' : ''}`}>
                        <div className="prep-item-top">
                          <div className="prep-item-main">
                            <div className="prep-item-title-row">
                              <h4 className="prep-item-heading">{item.heading}</h4>
                              <span className={`prep-type-badge ${typeBadgeClass(item.materialType)}`}>
                                {item.materialType}
                              </span>
                            </div>
                            <div className="prep-item-meta">
                              <LuClock aria-hidden="true" />
                              <span>Updated {formatMaterialTimestamp(item.updatedAt)}</span>
                            </div>
                          </div>

                          <div className="prep-item-actions">
                            <button
                              type="button"
                              className="prep-act-btn"
                              onClick={() => toggleExpand(item.id)}
                              title={isOpen ? 'Hide content' : 'View / Expand content'}
                              aria-expanded={isOpen}
                            >
                              {isOpen ? <LuEyeOff /> : <LuEye />}
                              <span>{isOpen ? 'Hide' : 'View'}</span>
                              {isOpen ? <LuChevronUp className="prep-chev" /> : <LuChevronDown className="prep-chev" />}
                            </button>
                            <button
                              type="button"
                              className={`prep-act-btn ${isCopied ? 'is-ok' : ''}`}
                              onClick={() => handleCopy(item)}
                              title="Copy content"
                            >
                              {isCopied ? <LuCheck /> : <LuCopy />}
                              <span>{isCopied ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              className="prep-act-btn"
                              onClick={() => openEditForm(item)}
                              title="Edit material"
                            >
                              <LuPencil />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="prep-act-btn is-danger"
                              onClick={() => handleDelete(item)}
                              title="Delete material"
                            >
                              <LuTrash2 />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="prep-item-content">
                            {item.content ? (
                              <pre className={item.materialType === 'JSON Guide' ? 'is-code' : ''}>{item.content}</pre>
                            ) : (
                              <p className="prep-empty-content mb-0">No content saved for this item yet.</p>
                            )}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <div className="ui-modal-foot">
        <button type="button" className="btn ui-btn ui-btn-secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}
