import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  LuCircle,
  LuEraser,
  LuPencil,
  LuPencilLine,
  LuRotateCcw,
  LuTrash2,
  LuType,
  LuX,
} from 'react-icons/lu'

const COLORS = [
  { label: 'Red', value: '#ef4444' },
  { label: 'Yellow', value: '#eab308' },
  { label: 'Green', value: '#22c55e' },
  { label: 'Blue', value: '#3b82f6' },
  { label: 'Purple', value: '#a855f7' },
  { label: 'White', value: '#ffffff' },
]

const STROKES = [
  { label: 'Thin', value: 2 },
  { label: 'Medium', value: 4 },
  { label: 'Thick', value: 8 },
]

function MousePointerIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
      <path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
      <path d="m13 13 6 6" />
    </svg>
  )
}

function ArrowUpRightIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
      <line x1="7" y1="17" x2="17" y2="7" />
      <polyline points="7 7 17 7 17 17" />
    </svg>
  )
}

function SquareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    </svg>
  )
}

/**
 * Floating Teaching & Annotation Toolbar
 * Full-screen portal overlay so drawing, highlighting, shapes, arrows and text annotations
 * work everywhere across the screen (lesson canvas, sidebars, headers, modals, and full-screen exam).
 * Closing cleanly resets active drawing mode, hides overlays, and restores normal interaction.
 */
export default function TeachingToolbar() {
  const [activeTool, setActiveTool] = useState('pointer') // pointer | pen | highlighter | text | arrow | rect | circle | eraser
  const [color, setColor] = useState('#ef4444')
  const [strokeWidth, setStrokeWidth] = useState(3)
  const [collapsed, setCollapsed] = useState(true) // Study Tools start closed so they never cover Save PDF / Previous / Next
  const [colorMenuOpen, setColorMenuOpen] = useState(false)
  const [strokeMenuOpen, setStrokeMenuOpen] = useState(false)

  // Elements: array of { id, type, points, text, x, y, x1, y1, x2, y2, color, width, opacity, fontSize }
  const [elements, setElements] = useState([])
  const [undoStack, setUndoStack] = useState([])
  const [redoStack, setRedoStack] = useState([])
  const [currentElement, setCurrentElement] = useState(null)
  const [activeTextId, setActiveTextId] = useState(null)

  const isDrawing = useRef(false)
  const currentRef = useRef(null)
  const elementsRef = useRef(elements)
  const svgRef = useRef(null)

  useEffect(() => {
    elementsRef.current = elements
  }, [elements])

  useEffect(() => {
    currentRef.current = currentElement
  }, [currentElement])

  const isAnnotating = !collapsed && activeTool !== 'pointer'

  // Prevent accidental page text selection globally whenever a drawing tool is active
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    if (isAnnotating) {
      document.body.classList.add('rk-annotating')
      window.getSelection?.()?.removeAllRanges?.()
    } else {
      document.body.classList.remove('rk-annotating')
    }
    return () => {
      document.body.classList.remove('rk-annotating')
    }
  }, [isAnnotating])

  const pushHistory = useCallback((newElems) => {
    setUndoStack((prev) => [...prev.slice(-25), elementsRef.current])
    setRedoStack([])
    setElements(newElems)
  }, [])

  const finishDrawing = useCallback(() => {
    if (!isDrawing.current) return
    isDrawing.current = false
    const active = currentRef.current
    if (active) {
      pushHistory([...elementsRef.current, active])
      currentRef.current = null
      setCurrentElement(null)
    }
  }, [pushHistory])

  // Complete drawing even if pointer is released outside the viewport/SVG
  useEffect(() => {
    if (!isAnnotating) return undefined
    const onEnd = () => finishDrawing()
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    window.addEventListener('blur', onEnd)
    return () => {
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      window.removeEventListener('blur', onEnd)
    }
  }, [isAnnotating, finishDrawing])

  // Close everything cleanly: toolbar, active tool, dropdown menus, in-progress strokes, and overlay
  const closeToolbar = useCallback(() => {
    isDrawing.current = false
    currentRef.current = null
    setCurrentElement(null)
    setActiveTextId(null)
    setActiveTool('pointer')
    setColorMenuOpen(false)
    setStrokeMenuOpen(false)
    setCollapsed(true)
    if (typeof document !== 'undefined') {
      document.body.classList.remove('rk-annotating')
    }
  }, [])

  // Allow Escape key to close Study Tools cleanly
  useEffect(() => {
    if (collapsed) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.target?.closest?.('.teaching-text-input')) {
        closeToolbar()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [collapsed, closeToolbar])

  const undo = () => {
    if (undoStack.length === 0) return
    const prev = undoStack[undoStack.length - 1]
    setRedoStack((r) => [...r, elements])
    setUndoStack((u) => u.slice(0, -1))
    setElements(prev)
  }

  const redo = () => {
    if (redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setUndoStack((u) => [...u, elements])
    setRedoStack((r) => r.slice(0, -1))
    setElements(next)
  }

  const clearAll = () => {
    if (elements.length === 0) return
    pushHistory([])
  }

  // Viewport-relative coords for full-screen fixed overlay
  const getCoords = (e) => {
    if (!svgRef.current) return { x: e.clientX, y: e.clientY }
    const rect = svgRef.current.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const handlePointerDown = (e) => {
    if (collapsed || activeTool === 'pointer') return
    if (e.button && e.button !== 0) return
    if (e.target.closest?.('.teaching-text-input') || e.target.closest?.('.teaching-floating-toolbar')) return

    // Stop browser text selection immediately
    e.preventDefault()
    window.getSelection?.()?.removeAllRanges?.()
    setColorMenuOpen(false)
    setStrokeMenuOpen(false)

    const { x, y } = getCoords(e)

    if (activeTool === 'eraser') {
      const targetNode = e.target.closest?.('[data-annotation-id]')
      const id = targetNode?.getAttribute('data-annotation-id')
      if (id) {
        pushHistory(elements.filter((el) => el.id !== id))
      }
      return
    }

    if (activeTool === 'text') {
      const newText = {
        id: 'txt_' + Date.now(),
        type: 'text',
        x,
        y,
        text: 'Click to type',
        color,
        fontSize: Math.max(14, strokeWidth * 5),
      }
      pushHistory([...elements, newText])
      setActiveTextId(newText.id)
      return
    }

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch { /* ignore */ }

    isDrawing.current = true
    let nextEl = null

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      nextEl = {
        id: 'draw_' + Date.now(),
        type: activeTool,
        points: [{ x, y }],
        color,
        width: activeTool === 'highlighter' ? strokeWidth * 3.5 : strokeWidth,
        opacity: activeTool === 'highlighter' ? 0.38 : 1,
      }
    } else if (activeTool === 'arrow') {
      nextEl = {
        id: 'arrow_' + Date.now(),
        type: 'arrow',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        color,
        width: strokeWidth,
      }
    } else if (activeTool === 'rect') {
      nextEl = {
        id: 'rect_' + Date.now(),
        type: 'rect',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        color,
        width: strokeWidth,
      }
    } else if (activeTool === 'circle') {
      nextEl = {
        id: 'circle_' + Date.now(),
        type: 'circle',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        color,
        width: strokeWidth,
      }
    }

    currentRef.current = nextEl
    setCurrentElement(nextEl)
  }

  const handlePointerMove = (e) => {
    if (!isDrawing.current || !currentRef.current) return
    e.preventDefault()
    const { x, y } = getCoords(e)

    if (currentRef.current.type === 'pen' || currentRef.current.type === 'highlighter') {
      setCurrentElement((prev) => {
        if (!prev) return prev
        const updated = { ...prev, points: [...prev.points, { x, y }] }
        currentRef.current = updated
        return updated
      })
    } else if (
      currentRef.current.type === 'arrow' ||
      currentRef.current.type === 'rect' ||
      currentRef.current.type === 'circle'
    ) {
      setCurrentElement((prev) => {
        if (!prev) return prev
        const updated = { ...prev, x2: x, y2: y }
        currentRef.current = updated
        return updated
      })
    }
  }

  const handlePointerUp = (e) => {
    try {
      if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch { /* ignore */ }
    finishDrawing()
  }

  const getPathData = (points) => {
    if (!points || points.length === 0) return ''
    if (points.length === 1) return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y + 0.1}`
    return points.reduce(
      (acc, pt, i) => (i === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`),
      ''
    )
  }

  const renderArrow = (el) => {
    const { x1, y1, x2, y2, color: strokeColor, width, id } = el
    const headLength = Math.max(12, width * 3)
    const angle = Math.atan2(y2 - y1, x2 - x1)
    const arrowX1 = x2 - headLength * Math.cos(angle - Math.PI / 6)
    const arrowY1 = y2 - headLength * Math.sin(angle - Math.PI / 6)
    const arrowX2 = x2 - headLength * Math.cos(angle + Math.PI / 6)
    const arrowY2 = y2 - headLength * Math.sin(angle + Math.PI / 6)

    return (
      <g key={id} data-annotation-id={id} className="annotation-shape">
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={strokeColor}
          strokeWidth={width}
          strokeLinecap="round"
        />
        <polygon
          points={`${x2},${y2} ${arrowX1},${arrowY1} ${arrowX2},${arrowY2}`}
          fill={strokeColor}
        />
      </g>
    )
  }

  const renderRect = (el) => {
    const { x1, y1, x2, y2, color: strokeColor, width, id } = el
    const x = Math.min(x1, x2)
    const y = Math.min(y1, y2)
    const w = Math.abs(x2 - x1)
    const h = Math.abs(y2 - y1)
    return (
      <rect
        key={id}
        data-annotation-id={id}
        x={x}
        y={y}
        width={w}
        height={h}
        fill="transparent"
        stroke={strokeColor}
        strokeWidth={width}
        rx={4}
        className="annotation-shape"
      />
    )
  }

  const renderCircle = (el) => {
    const { x1, y1, x2, y2, color: strokeColor, width, id } = el
    const cx = (x1 + x2) / 2
    const cy = (y1 + y2) / 2
    const rx = Math.abs(x2 - x1) / 2
    const ry = Math.abs(y2 - y1) / 2
    return (
      <ellipse
        key={id}
        data-annotation-id={id}
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="transparent"
        stroke={strokeColor}
        strokeWidth={width}
        className="annotation-shape"
      />
    )
  }

  const ui = (
    <>
      {/* 1. Floating Annotation Toolbar (always above overlay & modals) */}
      <aside
        className={`teaching-floating-toolbar ${collapsed ? 'is-collapsed' : ''}`}
        aria-label="Teaching and Annotation Toolbar"
      >
        {collapsed ? (
          <button
            type="button"
            className="teaching-toolbar-expand-btn"
            onClick={() => setCollapsed(false)}
            title="Open Teaching & Annotation Toolbar"
            aria-label="Open Teaching Toolbar"
          >
            <LuPencil />
            <span className="expand-label">Study Tools</span>
          </button>
        ) : (
          <div className="teaching-toolbar-bar">
            {/* Pointer */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'pointer' ? 'on' : ''}`}
              onClick={() => setActiveTool('pointer')}
              title="Pointer / Select (Browse normally)"
              aria-label="Pointer"
            >
              <MousePointerIcon />
            </button>

            {/* Pen */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'pen' ? 'on' : ''}`}
              onClick={() => setActiveTool('pen')}
              title="Freehand Drawing (Pen)"
              aria-label="Pen"
            >
              <LuPencil />
            </button>

            {/* Highlighter */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'highlighter' ? 'on' : ''}`}
              onClick={() => setActiveTool('highlighter')}
              title="Highlighter"
              aria-label="Highlighter"
            >
              <LuPencilLine />
            </button>

            {/* Text Annotation */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'text' ? 'on' : ''}`}
              onClick={() => setActiveTool('text')}
              title="Text Annotation (Click to type)"
              aria-label="Text"
            >
              <LuType />
            </button>

            {/* Arrow */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'arrow' ? 'on' : ''}`}
              onClick={() => setActiveTool('arrow')}
              title="Draw Arrow"
              aria-label="Arrow"
            >
              <ArrowUpRightIcon />
            </button>

            {/* Rectangle */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'rect' ? 'on' : ''}`}
              onClick={() => setActiveTool('rect')}
              title="Draw Rectangle"
              aria-label="Rectangle"
            >
              <SquareIcon />
            </button>

            {/* Circle */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'circle' ? 'on' : ''}`}
              onClick={() => setActiveTool('circle')}
              title="Draw Circle"
              aria-label="Circle"
            >
              <LuCircle />
            </button>

            <span className="tt-sep" aria-hidden="true" />

            {/* Color Swatch / Picker */}
            <div className="position-relative">
              <button
                type="button"
                className="tt-btn tt-color-trigger"
                onClick={() => {
                  setColorMenuOpen((o) => !o)
                  setStrokeMenuOpen(false)
                }}
                title="Choose Color"
                aria-label="Color Picker"
              >
                <span className="tt-color-dot" style={{ backgroundColor: color }} />
              </button>
              {colorMenuOpen && (
                <div className="tt-dropdown tt-color-menu">
                  {COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className={`tt-color-opt ${color === c.value ? 'selected' : ''}`}
                      style={{ backgroundColor: c.value }}
                      onClick={() => {
                        setColor(c.value)
                        setColorMenuOpen(false)
                      }}
                      title={c.label}
                      aria-label={c.label}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Stroke Size */}
            <div className="position-relative">
              <button
                type="button"
                className="tt-btn"
                onClick={() => {
                  setStrokeMenuOpen((o) => !o)
                  setColorMenuOpen(false)
                }}
                title="Stroke Width"
                aria-label="Stroke Width"
              >
                <span className="tt-stroke-preview" style={{ height: Math.min(8, Math.max(2, strokeWidth)) }} />
              </button>
              {strokeMenuOpen && (
                <div className="tt-dropdown tt-stroke-menu">
                  {STROKES.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      className={`tt-stroke-opt ${strokeWidth === s.value ? 'selected' : ''}`}
                      onClick={() => {
                        setStrokeWidth(s.value)
                        setStrokeMenuOpen(false)
                      }}
                    >
                      <span className="tt-stroke-line" style={{ height: s.value }} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span className="tt-sep" aria-hidden="true" />

            {/* Undo */}
            <button
              type="button"
              className="tt-btn"
              disabled={undoStack.length === 0}
              onClick={undo}
              title="Undo annotation"
              aria-label="Undo"
            >
              <LuRotateCcw />
            </button>

            {/* Redo */}
            <button
              type="button"
              className="tt-btn"
              disabled={redoStack.length === 0}
              onClick={redo}
              title="Redo annotation"
              aria-label="Redo"
            >
              <LuRotateCcw style={{ transform: 'scaleX(-1)' }} />
            </button>

            {/* Eraser */}
            <button
              type="button"
              className={`tt-btn ${activeTool === 'eraser' ? 'on' : ''}`}
              onClick={() => setActiveTool(activeTool === 'eraser' ? 'pointer' : 'eraser')}
              title="Eraser (Click any drawing to erase)"
              aria-label="Eraser"
            >
              <LuEraser />
            </button>

            {/* Clear All */}
            <button
              type="button"
              className="tt-btn text-danger-soft"
              disabled={elements.length === 0}
              onClick={clearAll}
              title="Clear all annotations"
              aria-label="Clear All"
            >
              <LuTrash2 />
            </button>

            <span className="tt-sep" aria-hidden="true" />

            {/* Close Everything */}
            <button
              type="button"
              className="tt-btn tt-close-btn"
              onClick={closeToolbar}
              title="Close Study Tools (exits drawing mode and hides annotations)"
              aria-label="Close Study Tools"
            >
              <LuX />
            </button>
          </div>
        )}
      </aside>

      {/* 2. Full-Viewport Annotation SVG Overlay (works everywhere, hidden cleanly when closed) */}
      {!collapsed && (
        <svg
          ref={svgRef}
          className={`teaching-annotation-overlay ${activeTool !== 'pointer' ? 'active-drawing' : ''}`}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100dvh',
            pointerEvents: activeTool === 'pointer' ? 'none' : 'auto',
            touchAction: activeTool === 'pointer' ? 'auto' : 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            cursor:
              activeTool === 'eraser'
                ? 'cell'
                : activeTool === 'text'
                ? 'text'
                : activeTool === 'pointer'
                ? 'default'
                : 'crosshair',
            zIndex: 2100,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {elements.map((el) => {
            if (el.type === 'pen' || el.type === 'highlighter') {
              return (
                <path
                  key={el.id}
                  data-annotation-id={el.id}
                  d={getPathData(el.points)}
                  fill="none"
                  stroke={el.color}
                  strokeWidth={el.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={el.opacity || 1}
                  className="annotation-path"
                />
              )
            }
            if (el.type === 'arrow') return renderArrow(el)
            if (el.type === 'rect') return renderRect(el)
            if (el.type === 'circle') return renderCircle(el)
            return null
          })}

          {currentElement && (
            <>
              {(currentElement.type === 'pen' || currentElement.type === 'highlighter') && (
                <path
                  d={getPathData(currentElement.points)}
                  fill="none"
                  stroke={currentElement.color}
                  strokeWidth={currentElement.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={currentElement.opacity || 1}
                />
              )}
              {currentElement.type === 'arrow' && renderArrow(currentElement)}
              {currentElement.type === 'rect' && renderRect(currentElement)}
              {currentElement.type === 'circle' && renderCircle(currentElement)}
            </>
          )}
        </svg>
      )}

      {/* 3. Full-Viewport Text Annotations Overlay (hidden cleanly when closed) */}
      {!collapsed && (
        <div
          className="teaching-text-container"
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100dvh',
            pointerEvents: 'none',
            zIndex: 2101,
          }}
        >
          {elements
            .filter((el) => el.type === 'text')
            .map((txt) => (
              <div
                key={txt.id}
                style={{
                  position: 'absolute',
                  left: txt.x,
                  top: txt.y,
                  pointerEvents: activeTool !== 'pointer' ? 'auto' : 'none',
                }}
                className="teaching-text-bubble"
              >
                {activeTextId === txt.id ? (
                  <input
                    type="text"
                    autoFocus
                    className="teaching-text-input"
                    defaultValue={txt.text}
                    style={{ color: txt.color, fontSize: txt.fontSize }}
                    onBlur={(e) => {
                      const val = e.target.value.trim() || 'Note'
                      pushHistory(
                        elements.map((el) => (el.id === txt.id ? { ...el, text: val } : el))
                      )
                      setActiveTextId(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.target.blur()
                    }}
                  />
                ) : (
                  <span
                    style={{ color: txt.color, fontSize: txt.fontSize }}
                    onClick={() => {
                      if (activeTool === 'eraser') {
                        pushHistory(elements.filter((el) => el.id !== txt.id))
                      } else if (activeTool === 'text' || activeTool === 'pen') {
                        setActiveTextId(txt.id)
                      }
                    }}
                    className="teaching-text-span"
                  >
                    {txt.text}
                  </span>
                )}
              </div>
            ))}
        </div>
      )}
    </>
  )

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(ui, document.body)
  }
  return ui
}
