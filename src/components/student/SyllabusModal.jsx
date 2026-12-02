import { useEffect, useState } from 'react'
import { LuBookOpen, LuCircleAlert, LuDownload, LuFileText, LuGraduationCap, LuImage, LuX } from 'react-icons/lu'
import Modal from '../Modal'
import { loadSyllabusFile, syllabusFilesOf } from '../../services/portalService'
import { parseSyllabusJson, syllabusToPlainText } from '../../lib/syllabusFormat'

function isJsonOrTextFile(file) {
  if (!file) return false
  const type = String(file.type || '').toLowerCase()
  const name = String(file.name || '').toLowerCase()
  return (
    type === 'application/json' ||
    type === 'text/plain' ||
    type.endsWith('+json') ||
    name.endsWith('.json') ||
    name.endsWith('.txt')
  )
}

function txtDownloadName(fileName, title) {
  const base = (fileName || title || 'syllabus').replace(/\.[^.]+$/, '').trim() || 'syllabus'
  return `${base}.txt`
}

/** View / download the syllabus files of a portal (several files: pick one from the list). PDF, image, and structured JSON/text preview. */
export default function SyllabusModal({ show, onClose, portal }) {
  const files = syllabusFilesOf(portal)
  const [active, setActive] = useState(0)
  const [state, setState] = useState('loading') // loading | ready | missing | error
  const [file, setFile] = useState(null)
  const [url, setUrl] = useState('')
  const [txtUrl, setTxtUrl] = useState('')
  const [parsed, setParsed] = useState(null)
  const filesKey = files.map((f) => f.id).join('|')

  useEffect(() => { if (show) setActive(0) }, [show, filesKey])

  useEffect(() => {
    const meta = files[active]
    if (!show || !portal || !meta) return undefined
    let alive = true
    let objectUrl = ''
    let cleanTxtUrl = ''
    setState('loading'); setFile(null); setUrl(''); setTxtUrl(''); setParsed(null)
    ;(async () => {
      try {
        const f = await loadSyllabusFile(portal.id, meta)
        if (!alive) return
        if (!f?.url) return setState('missing')
        let blob = null
        try { blob = await (await fetch(f.url)).blob() } catch { blob = null } // some hosts block fetch — the direct URL still works for preview
        if (!alive) return

        const textLike = isJsonOrTextFile(f)
        if (textLike) {
          if (!blob) return setState('error')
          const raw = await blob.text()
          if (!alive) return
          const result = parseSyllabusJson(raw, f.name, f.type)
          setParsed(result)
          if (result.isStructured) {
            const readableTxt = syllabusToPlainText(result, f.name || portal?.name)
            cleanTxtUrl = URL.createObjectURL(new Blob([readableTxt], { type: 'text/plain;charset=utf-8' }))
            setTxtUrl(cleanTxtUrl)
          }
        }

        if (blob) {
          objectUrl = URL.createObjectURL(new Blob([blob], { type: f.type || blob.type || 'application/octet-stream' }))
          setUrl(objectUrl)
        } else {
          setUrl(f.url)
        }
        setFile(f); setState('ready')
      } catch (e) { console.error(e); if (alive) setState('error') }
    })()
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      if (cleanTxtUrl) URL.revokeObjectURL(cleanTxtUrl)
    }
  }, [show, portal, active, filesKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const isPdf = state === 'ready' && file?.type === 'application/pdf'
  const isImage = state === 'ready' && file?.type?.startsWith('image/')
  const isTextLike = state === 'ready' && !isPdf && !isImage && isJsonOrTextFile(file)

  return (
    <Modal show={show} onClose={onClose} className="ui-modal ui-modal-lg syllabus-modal" labelledBy="syl-title">
      <div className="ui-modal-head">
        <span className="ui-modal-icon"><LuFileText /></span>
        <div className="flex-grow-1 min-w-0">
          <h2 id="syl-title">Syllabus</h2>
          <p className="text-truncate">{parsed?.isStructured && parsed.title ? parsed.title : (file?.name || files[active]?.name || portal?.name)}</p>
        </div>
        <button type="button" className="ui-x" onClick={onClose} aria-label="Close"><LuX /></button>
      </div>
      {files.length > 1 && (
        <div className="syl-tabs" role="tablist" aria-label="Syllabus files">
          {files.map((f, i) => (
            <button key={f.id} type="button" role="tab" aria-selected={i === active} className={i === active ? 'on' : ''} onClick={() => setActive(i)} title={f.name}>
              {f.type?.startsWith('image/') ? <LuImage /> : <LuFileText />}<span>{f.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="ui-modal-body syllabus-view">
        {state === 'loading' && <div className="syllabus-msg"><span className="spinner-border text-info" /></div>}
        {(state === 'missing' || state === 'error' || files.length === 0) && (
          <div className="syllabus-msg">
            <LuCircleAlert className="fs-1 text-warning" />
            <p className="mb-0">{state === 'error' ? 'Could not load the syllabus. Please try again.' : 'No syllabus is available for this course.'}</p>
          </div>
        )}
        {isPdf && <iframe className="syllabus-frame" src={url} title="Syllabus PDF" />}
        {isImage && <img className="syllabus-img" src={url} alt="Syllabus" />}

        {isTextLike && parsed?.isStructured && (
          <div className="syl-doc">
            <header className="syl-doc-head">
              <div className="syl-doc-title-row">
                <h3 className="syl-doc-title">{parsed.title || portal?.name || 'Course Syllabus'}</h3>
                {parsed.syllabusType && (
                  <span className="syl-type-badge">{parsed.syllabusType}</span>
                )}
              </div>

              {(parsed.exam || parsed.subject || (parsed.meta && parsed.meta.length > 0)) && (
                <div className="syl-doc-meta">
                  {parsed.exam && (
                    <span className="syl-meta-chip">
                      <LuGraduationCap aria-hidden="true" />
                      <span><b>Exam:</b> {parsed.exam}</span>
                    </span>
                  )}
                  {parsed.subject && (
                    <span className="syl-meta-chip">
                      <LuBookOpen aria-hidden="true" />
                      <span><b>Subject:</b> {parsed.subject}</span>
                    </span>
                  )}
                  {parsed.meta?.map((m, idx) => (
                    <span key={`${m.label}-${idx}`} className="syl-meta-chip">
                      <span><b>{m.label}:</b> {m.value}</span>
                    </span>
                  ))}
                </div>
              )}

              {parsed.description && <p className="syl-doc-desc">{parsed.description}</p>}
            </header>

            {parsed.parts?.length > 0 ? (
              <div className="syl-parts">
                {parsed.parts.map((part, pIdx) => {
                  const hasPartHeader = Boolean(part.partLabel || part.title)
                  return (
                    <section key={`part-${pIdx}`} className="syl-part">
                      {hasPartHeader && (
                        <div className="syl-part-head">
                          {part.partLabel && <span className="syl-part-badge">{part.partLabel}</span>}
                          {part.title && <h4 className="syl-part-title">{part.title}</h4>}
                        </div>
                      )}
                      {part.description && <p className="syl-part-desc">{part.description}</p>}

                      <div className="syl-sections">
                        {part.sections?.map((sec, sIdx) => (
                          <div key={`sec-${pIdx}-${sIdx}`} className="syl-section">
                            <div className="syl-section-head">
                              <span className="syl-sec-num">{sec.id || sIdx + 1}</span>
                              <h5 className="syl-sec-title">{sec.title}</h5>
                            </div>
                            {sec.description && <p className="syl-sec-desc">{sec.description}</p>}
                            {sec.topics?.length > 0 && (
                              <ul className="syl-topics">
                                {sec.topics.map((topic, tIdx) => (
                                  <li key={`t-${pIdx}-${sIdx}-${tIdx}`}>
                                    <span>{topic.text}</span>
                                    {topic.subtopics?.length > 0 && (
                                      <ul className="syl-subtopics">
                                        {topic.subtopics.map((sub, subIdx) => (
                                          <li key={`st-${subIdx}`}>{sub}</li>
                                        ))}
                                      </ul>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )
                })}
              </div>
            ) : (
              <div className="syllabus-msg">
                <p className="mb-0">No syllabus sections were found in this file.</p>
              </div>
            )}
          </div>
        )}

        {isTextLike && parsed && !parsed.isStructured && (
          <div className="syl-plain-wrap">
            <div className="syl-plain-text">{parsed.plainText || 'This syllabus file is empty.'}</div>
          </div>
        )}
      </div>
      <div className="ui-modal-foot syl-modal-foot">
        <button type="button" className="btn ui-btn ui-btn-secondary" onClick={onClose}>Close</button>
        {state === 'ready' && isTextLike && parsed?.isStructured && txtUrl ? (
          <div className="syl-dl-group">
            <a
              className="btn ui-btn ui-btn-secondary"
              href={url}
              download={file.name}
              target="_blank"
              rel="noopener noreferrer"
            >
              <LuDownload /> Original
            </a>
            <a
              className="btn ui-btn ui-btn-primary"
              href={txtUrl}
              download={txtDownloadName(file.name, parsed.title)}
            >
              <LuDownload /> Download (.txt)
            </a>
          </div>
        ) : (
          state === 'ready' && (
            <a className="btn ui-btn ui-btn-primary" href={url} download={file.name} target="_blank" rel="noopener noreferrer">
              <LuDownload /> Download
            </a>
          )
        )}
      </div>
    </Modal>
  )
}
