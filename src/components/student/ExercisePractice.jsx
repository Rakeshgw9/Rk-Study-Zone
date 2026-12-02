import { useMemo, useState } from 'react'
import { LuChevronDown, LuCircleCheck, LuCircleX, LuDumbbell, LuRotateCcw } from 'react-icons/lu'
import { RichHtml } from '../ui/RichText'
import { normalizeExercise } from '../../lib/smartNotesConverter'

const L = 'ABCDEF'

/** Collapsible "Practice Exercise" under the notes of a PDF / Text to JSON block. Practice only: nothing is scored or stored,
 *  the learner picks an option and sees at once whether it is right, with the English (and Odia) explanation. */
export default function ExercisePractice({ exercises, title = 'Practice Exercise', defaultOpen = false }) {
  const list = useMemo(() => (Array.isArray(exercises) ? exercises : []).map(normalizeExercise).map((q) => ({ ...q, options: q.options.map((o, i) => ({ text: o, i })).filter((o) => o.text.trim()) })).filter((q) => q.question.trim() && q.options.length >= 2), [exercises])
  const [open, setOpen] = useState(defaultOpen)
  const [picked, setPicked] = useState({}) // question index → chosen option index
  if (!list.length) return null
  const done = Object.keys(picked).length
  const right = list.filter((q, k) => picked[k] === q.correctIndex).length

  return (
    <section className="p2j-ex" aria-label={title}>
      <button type="button" className="p2j-ex-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <LuDumbbell aria-hidden="true" /> <strong>{title}</strong>
        <small>{list.length} question{list.length === 1 ? '' : 's'}{done ? ` · ${right}/${done} correct` : ''}</small>
        <LuChevronDown className={`p2j-chev ${open ? 'open' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="p2j-ex-body">
          {list.map((q, k) => {
            const has = picked[k] !== undefined
            return (
              <div className="p2j-q" key={q.id}>
                <div className="p2j-q-text"><span className="p2j-q-n">{k + 1}.</span><RichHtml as="div" value={q.question} /></div>
                {q.odiaQuestion && <RichHtml as="div" className="p2j-odia" lang="or" value={q.odiaQuestion} />}
                <div className="p2j-opts" role="group" aria-label={`Options for question ${k + 1}`}>
                  {q.options.map((o, n) => {
                    const state = !has ? '' : o.i === q.correctIndex ? 'right' : picked[k] === o.i ? 'wrong' : 'dim'
                    return (
                      <button key={o.i} type="button" className={`p2j-opt ${state}`} disabled={has} onClick={() => setPicked((p) => ({ ...p, [k]: o.i }))}>
                        <span className="p2j-opt-l">{L[n]}</span><RichHtml as="span" className="p2j-opt-t" value={o.text} />
                        {state === 'right' && <LuCircleCheck aria-label="Correct" />}
                        {state === 'wrong' && <LuCircleX aria-label="Wrong" />}
                      </button>
                    )
                  })}
                </div>
                {has && (q.explanation || q.odiaExplanation) && (
                  <div className="p2j-expl" role="status">
                    <b>{picked[k] === q.correctIndex ? 'Correct!' : 'Not quite.'}</b>
                    {q.explanation && <RichHtml as="div" value={q.explanation} />}
                    {q.odiaExplanation && <RichHtml as="div" className="p2j-odia" lang="or" value={q.odiaExplanation} />}
                  </div>
                )}
              </div>
            )
          })}
          {done > 0 && (
            <div className="p2j-ex-foot">
              {done === list.length && <span className="p2j-score">Score: <b>{right}/{list.length}</b></span>}
              <button type="button" className="btn ui-btn ui-btn-secondary btn-sm" onClick={() => setPicked({})}><LuRotateCcw aria-hidden="true" /> Try again</button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
