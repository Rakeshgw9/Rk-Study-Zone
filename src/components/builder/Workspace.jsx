import {
  LuArrowDown,
  LuArrowLeft,
  LuArrowUp,
  LuBookOpen,
  LuChevronDown,
  LuChevronRight,
  LuCirclePlus,
  LuClock,
  LuCopy,
  LuEye,
  LuEyeOff,
  LuFileText,
  LuImage,
  LuLayers,
  LuPencilLine,
  LuPlus,
  LuSquarePen,
  LuTrash2,
} from 'react-icons/lu'
import HeadingBgLayers from '../ui/HeadingBg'
import { SliderView, YoutubeView } from './MediaBlocks'
import builderHero from '../../assets/builder-hero.jpg'
import { unitStats } from '../../lib/content'
import { blockTypeLabel, plural } from '../../lib/blockLabel'
import { ReadyBlockView } from './ReadyBlockEditor'
import { PlaygroundSummary } from './PlaygroundBlockEditor'
import { PdfToJsonSummary } from './PdfToJsonBlockEditor'
import McqPlayer from '../mcq/McqPlayer'
import SandboxFrame from '../ui/SandboxFrame'
import StudioView from '../ui/StudioView'
import { nativeStudio } from '../../lib/jsonStudio'
import TableView from '../ui/TableView'
import { RichToolbar } from '../ui/RichText'
import { isExamBlock } from '../../lib/mcq'
import { frameProps } from '../../lib/blockRender'
import { timeAgo } from '../../lib/id'
import { IconOf } from '../ui/icons'
import { BlockBadge } from './StructureTree'

export function Welcome({ onCreate }) {
  return (
    <div className="ws-welcome">
      <div
        className="ws-hero"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(4,10,24,.15), rgba(4,10,24,.85)), url(${builderHero})`,
        }}
      >
        <div className="ws-hero-inner">
          <span className="ws-hero-ico">
            <LuLayers />
          </span>
          <h2>Start Building Your Study Portal</h2>
          <p>Create units, add chapters and design engaging content for your students.</p>
          <button type="button" className="btn ui-btn ui-btn-primary btn-lg" onClick={onCreate}>
            <LuCirclePlus /> Create First Unit
          </button>
        </div>
      </div>
      <div className="ws-features">
        <div>
          <span className="f-ico blue">
            <LuLayers />
          </span>
          <b>Units</b>
          <small>Group your subject into major parts</small>
        </div>
        <div>
          <span className="f-ico purple">
            <LuBookOpen />
          </span>
          <b>Chapters</b>
          <small>Organize topics inside each unit</small>
        </div>
        <div>
          <span className="f-ico teal">
            <LuFileText />
          </span>
          <b>Content Blocks</b>
          <small>Ready-made lessons, JSON and MCQ tests</small>
        </div>
      </div>
    </div>
  )
}

/**
 * Breadcrumb Component
 * Uses clean .crumb styling without white button outlines, matching RK dark navy theme.
 */
export function Crumbs({ unit, chapter, block, onSelect, badge }) {
  return (
    <div className="ws-crumbs">
      <nav aria-label="Content path" className="d-flex align-items-center flex-wrap gap-1">
        <button type="button" className="crumb" onClick={() => onSelect({}, 'page')}>
          Units
        </button>
        {unit && (
          <>
            <LuChevronRight className="sep" />
            <button
              type="button"
              className={`crumb ${!chapter ? 'cur' : ''}`}
              onClick={() => onSelect({ unitId: unit.id }, 'page')}
            >
              {unit.title}
            </button>
          </>
        )}
        {chapter && (
          <>
            <LuChevronRight className="sep" />
            <button
              type="button"
              className={`crumb ${!block ? 'cur' : ''}`}
              onClick={() => onSelect({ unitId: unit.id, chapterId: chapter.id }, 'page')}
            >
              {chapter.title}
            </button>
          </>
        )}
        {block && (
          <>
            <LuChevronRight className="sep" />
            <span className="crumb cur">{blockTypeLabel(block.type)}</span>
          </>
        )}
      </nav>
      {badge}
    </div>
  )
}

export function StatsRow({ unit }) {
  const s = unitStats(unit)
  const last = Math.max(
    unit.updatedAt || 0,
    unit.createdAt || 0,
    ...unit.chapters.flatMap((c) => c.blocks.map((b) => b.updatedAt || 0))
  )
  return (
    <div className="ws-stats">
      <div>
        <span className="i blue">
          <LuBookOpen />
        </span>
        <span>
          <small>Chapters</small>
          <b>{s.chapters}</b>
        </span>
      </div>
      <div>
        <span className="i purple">
          <LuFileText />
        </span>
        <span>
          <small>Blocks</small>
          <b>{s.contents}</b>
        </span>
      </div>
      <div>
        <span className="i pink">
          <LuImage />
        </span>
        <span>
          <small>Media</small>
          <b>{s.media}</b>
        </span>
      </div>
      <div>
        <span className="i teal">
          <LuClock />
        </span>
        <span>
          <small>Last Updated</small>
          <b className="sm">{timeAgo(last)}</b>
        </span>
      </div>
    </div>
  )
}

export function UnitView({ unit, onSelect, onAddChapter, onEdit }) {
  const fullBg =
    unit.fullBackgroundMode === 'image' && unit.fullBackgroundImage
      ? `linear-gradient(90deg,rgba(4,10,24,.55),rgba(4,10,24,.15)),url(${unit.fullBackgroundImage})`
      : unit.fullBackgroundMode === 'gradient'
      ? `linear-gradient(120deg,${unit.fullStartColor || '#0d47a1'},${unit.fullEndColor || '#1976d2'})`
      : unit.fullBackgroundMode === 'color'
      ? unit.fullBackgroundColor || 'transparent'
      : 'transparent'

  return (
    <div
      className="ws-unit-surface"
      style={{
        background: fullBg,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        borderRadius: '14px',
        padding: '12px',
      }}
    >
      <StatsRow unit={unit} />
      <div
        className="ws-banner"
        style={{
          '--c': unit.color,
          color: unit.headingTextColor || '#fff',
          borderColor: unit.headingAccentColor || unit.color,
          background:
            unit.headingBackgroundMode === 'image' && unit.headingBackgroundImage
              ? `linear-gradient(90deg,rgba(4,10,24,.72),rgba(4,10,24,.28)),url(${unit.headingBackgroundImage}) center/cover`
              : unit.headingBackgroundMode === 'solid'
              ? unit.headingSolidColor || '#0d47a1'
              : `linear-gradient(110deg, ${unit.headingStartColor || '#0756b9'}, ${
                  unit.headingEndColor || '#087fcb'
                })`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <span className="b-ico" style={{ background: unit.color }}>
          <IconOf name={unit.icon} />
        </span>
        <div className="min-w-0">
          <h2
            title={unit.title}
            style={{
              fontSize: unit.headingSize || Math.max(18, (unit.titleSize || 18) + 6),
              color: unit.headingTextColor || '#fff',
            }}
          >
            {unit.title}
          </h2>
          {unit.description && (
            <p style={{ fontSize: unit.descSize, color: unit.headingTextColor || '#fff' }}>
              {unit.description}
            </p>
          )}
        </div>
        <button
          type="button"
          className="icon-mini b-edit"
          onClick={onEdit}
          aria-label="Edit unit"
          title="Edit unit"
        >
          <LuSquarePen />
        </button>
      </div>

      {unit.chapters.length === 0 ? (
        <div className="ws-empty">
          <div className="ws-empty-art">
            <LuBookOpen />
            <span className="plus">
              <LuPlus />
            </span>
          </div>
          <h3>No Chapters Added Yet</h3>
          <p>Start adding chapters to organize your unit content.</p>
          <button type="button" className="btn ui-btn ui-btn-primary" onClick={onAddChapter}>
            <LuCirclePlus /> Add Chapter
          </button>
        </div>
      ) : (
        <div className="ws-list">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h3 className="ws-h">Chapters ({unit.chapters.length})</h3>
            <button
              type="button"
              className="btn ui-btn ui-btn-secondary btn-sm"
              onClick={onAddChapter}
            >
              <LuPlus /> Add Chapter
            </button>
          </div>
          {unit.chapters.map((ch, i) => (
            <button
              key={ch.id}
              type="button"
              className="ws-item"
              style={{ '--c': ch.color }}
              onClick={() => onSelect({ unitId: unit.id, chapterId: ch.id }, 'page')}
            >
              <span className="n">{i + 1}</span>
              <span className="min-w-0 flex-grow-1 text-start">
                <b>{ch.title}</b>
                <small>{plural(ch.blocks.length, 'block')}</small>
              </span>
              <LuChevronRight />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}


/**
 * Mobile-only collapsible accordion listing all units of the portal.
 * Chapters are collapsed by default unless expanded by tapping or restored from last-edited state.
 */
export function MobileUnitsAccordion({
  units = [],
  activeUnitId,
  activeChapterId,
  expandedUnitIds = {},
  onToggleUnit,
  onSelect,
  onAddChapter,
  onEditUnit,
  onCreateUnit,
}) {
  return (
    <div className="ws-mobile-units d-lg-none" aria-label="All portal units">
      <div className="ws-mob-units-head">
        <div className="min-w-0">
          <h2 className="ws-mob-units-title">Portal Units ({units.length})</h2>
          <small className="text-soft">Tap a unit to expand its chapters</small>
        </div>
        <button
          type="button"
          className="btn ui-btn ui-btn-primary btn-sm"
          onClick={onCreateUnit}
        >
          <LuCirclePlus /> New Unit
        </button>
      </div>

      <div className="ws-mob-accordion">
        {units.map((u, idx) => {
          const isOpen = !!expandedUnitIds[u.id]
          const isActive = u.id === activeUnitId
          const bannerBg =
            u.headingBackgroundMode === 'image' && u.headingBackgroundImage
              ? `linear-gradient(90deg,rgba(4,10,24,.75),rgba(4,10,24,.35)),url(${u.headingBackgroundImage}) center/cover`
              : u.headingBackgroundMode === 'solid'
              ? u.headingSolidColor || '#0d47a1'
              : `linear-gradient(110deg, ${u.headingStartColor || '#0756b9'}, ${
                  u.headingEndColor || '#087fcb'
                })`

          return (
            <section
              key={u.id}
              data-mobile-unit-id={u.id}
              className={`ws-mob-unit-card ${isOpen ? 'is-open' : ''} ${isActive ? 'is-active' : ''}`}
            >
              <div
                className="ws-mob-unit-head"
                role="button"
                tabIndex={0}
                aria-expanded={isOpen}
                style={{
                  '--c': u.color,
                  background: bannerBg,
                  color: u.headingTextColor || '#fff',
                  borderColor: u.headingAccentColor || u.color,
                }}
                onClick={() => onToggleUnit(u.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onToggleUnit(u.id)
                  }
                }}
              >
                <span className="b-ico" style={{ background: u.color }}>
                  <IconOf name={u.icon} />
                </span>
                <div className="ws-mob-unit-copy min-w-0 flex-grow-1">
                  <span className="ws-mob-unit-kicker">
                    Unit {idx + 1} · {plural(u.chapters.length, 'chapter')}
                  </span>
                  <h3 className="ws-mob-unit-name" title={u.title}>
                    {u.title}
                  </h3>
                </div>
                <button
                  type="button"
                  className="icon-mini ws-mob-unit-edit"
                  onClick={(e) => {
                    e.stopPropagation()
                    onEditUnit(u)
                  }}
                  aria-label={`Edit ${u.title}`}
                  title="Edit unit"
                >
                  <LuSquarePen />
                </button>
                <span className={`ws-mob-unit-chevron ${isOpen ? 'is-open' : ''}`} aria-hidden="true">
                  {isOpen ? <LuChevronDown /> : <LuChevronRight />}
                </span>
              </div>

              <div className={`ws-mob-unit-body ${isOpen ? 'is-open' : ''}`} aria-hidden={!isOpen}>
                <div className="ws-mob-unit-body-inner">
                  <StatsRow unit={u} />
                  {u.chapters.length === 0 ? (
                    <div className="ws-empty ws-mob-empty">
                      <p className="mb-2">No chapters in this unit yet.</p>
                      <button
                        type="button"
                        className="btn ui-btn ui-btn-primary btn-sm"
                        onClick={() => onAddChapter(u.id)}
                      >
                        <LuCirclePlus /> Add Chapter
                      </button>
                    </div>
                  ) : (
                    <div className="ws-list">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <h4 className="ws-h mb-0">Chapters ({u.chapters.length})</h4>
                        <button
                          type="button"
                          className="btn ui-btn ui-btn-secondary btn-sm"
                          onClick={() => onAddChapter(u.id)}
                        >
                          <LuPlus /> Add Chapter
                        </button>
                      </div>
                      {u.chapters.map((ch, ci) => (
                        <button
                          key={ch.id}
                          type="button"
                          className={`ws-item ${ch.id === activeChapterId ? 'is-active' : ''}`}
                          style={{ '--c': ch.color }}
                          onClick={() => onSelect({ unitId: u.id, chapterId: ch.id }, 'page')}
                        >
                          <span className="n">{ci + 1}</span>
                          <span className="min-w-0 flex-grow-1 text-start">
                            <b>{ch.title}</b>
                            <small>{plural(ch.blocks.length, 'block')}</small>
                          </span>
                          <LuChevronRight />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function ChapterBar({ chapter, onEdit, onDuplicate, onDelete, back }) {
  const titlePx = `${chapter.headingSize || chapter.titleSize || 18}px`
  return (
    <div
      className={`ws-chbar chbg-${chapter.headingBackgroundMode || 'gradient'} ${
        chapter.headingBackgroundMode === 'image' ? 'has-hb' : ''
      }`}
      style={{
        '--c': chapter.headingAccentColor || chapter.color,
        color: chapter.headingTextColor || '#fff',
        background:
          chapter.headingBackgroundMode === 'image'
            ? '#0b1f44'
            : chapter.headingBackgroundMode === 'solid'
            ? chapter.headingSolidColor || '#173b83'
            : `linear-gradient(110deg, ${
                chapter.headingStartColor || '#087f5b'
              }, ${chapter.headingEndColor || '#0d6efd'})`,
        borderColor: chapter.headingAccentColor || chapter.color,
      }}
    >
      <HeadingBgLayers chapter={chapter} />
      {back && (
        <button
          type="button"
          className="icon-mini"
          onClick={back}
          aria-label="Back to chapter"
        >
          <LuArrowLeft />
        </button>
      )}
      <span className="ch-ico">
        <LuBookOpen />
      </span>
      <span className="ch-heading-copy">
        <span
          className="t"
          title={chapter.title}
          style={{
            '--ch-title-size': titlePx,
            fontSize: 'var(--ch-title-size)',
            color: chapter.headingTextColor || '#fff',
          }}
        >
          {chapter.title}
        </span>
        {chapter.description && <small title={chapter.description}>{chapter.description}</small>}
      </span>
      <span className="ms-auto d-flex gap-1 ws-chbar-actions">
        <button
          type="button"
          className="icon-mini"
          onClick={onEdit}
          aria-label="Edit chapter"
          title="Edit"
        >
          <LuPencilLine />
        </button>
        <button
          type="button"
          className="icon-mini"
          onClick={onDuplicate}
          aria-label="Duplicate chapter"
          title="Duplicate"
        >
          <LuCopy />
        </button>
        <button
          type="button"
          className="icon-mini danger"
          onClick={onDelete}
          aria-label="Delete chapter"
          title="Delete"
        >
          <LuTrash2 />
        </button>
      </span>
    </div>
  )
}

function ChapterBlockContent({ block, onEditData, onUploadImage, editor }) {
  if (editor) return editor
  if (
    [
      'heading-paragraph',
      'heading-image',
      'heading-list',
      'heading-example',
      'multi-heading',
      'image-to-text',
    ].includes(block.type)
  ) {
    return <ReadyBlockView block={block} onEdit={onEditData} onUploadImage={onUploadImage} />
  }
  if (block.type === 'mcq') {
    return (
      <>
        {isExamBlock(block) && (
          <div className="exam-flag">
            Chapter exam — students open it from the “Take Exam” button in the lesson sidebar.
          </div>
        )}
        <McqPlayer data={block.data} mode="preview" compact />
      </>
    )
  }
  if (block.type === 'table') return <TableView data={block.data} />
  if (block.type === 'playground') return <PlaygroundSummary block={block} />
  if (block.type === 'pdfToJson') return <PdfToJsonSummary block={block} />
  if (block.type === 'youtube') return <YoutubeView block={block} preview />
  if (block.type === 'slider') return <SliderView block={block} preview />
  if (block.type === 'json') {
    const ns = nativeStudio(block.data) // JSON Studio: native render, no iframe
    if (ns) return <StudioView sections={ns.sections} theme={ns.theme} textStyle={ns.textStyle} blockId={block.id} full={false} customCss={block.data.customCss || ''} />
  }
  const props = frameProps(block)
  if (props)
    return <SandboxFrame {...props} title={block.title || 'Lesson content'} minHeight={120} />
  return <div className="chapter-block-unsupported">Preview is not available for this block type.</div>
}

/** Extract clicked JSON Studio section id (if any) from a click event inside a block. */
function sectionIdFromClick(e, blockId) {
  const secEl = e.target?.closest?.('[id^="js-sec-"], [id^="sec-"]')
  if (!secEl?.id) return null
  if (secEl.id.startsWith('js-sec-')) return secEl.id.slice(7) || null
  const prefix = `sec-${blockId}-`
  if (secEl.id.startsWith(prefix)) return secEl.id.slice(prefix.length) || null
  return null
}

/**
 * Chapter Artboard Workspace
 * RichToolbar sits above "Chapter content" with sticky behavior via .rt-sticky,
 * appearing only when a rich-text block is selected.
 */
export function ChapterView({
  unit,
  chapter,
  selectedBlockId,
  workingBlock,
  onSelect,
  onEditData,
  onUploadImage,
  onAddBlock,
  act,
  renderEditor,
  showFormattingToolbar,
}) {
  return (
    <div
      className="ws-blocks chapter-artboard"
      style={{
        background:
          chapter.fullBackgroundMode === 'solid'
            ? chapter.fullSolidColor || 'transparent'
            : chapter.fullBackgroundMode === 'gradient'
            ? `linear-gradient(120deg,${chapter.fullStartColor || '#0d47a1'},${
                chapter.fullEndColor || '#1976d2'
              })`
            : undefined,
      }}
    >
      {showFormattingToolbar && (
        <div className="rt-sticky">
          <RichToolbar />
        </div>
      )}

      <div className="chapter-artboard-head">
        <div>
          <b>Chapter content</b>
          <small>
            {plural(chapter.blocks.length, 'content block')} · all blocks are shown below
          </small>
        </div>
        <button
          type="button"
          className="btn ui-btn ui-btn-secondary btn-sm"
          onClick={() => onAddBlock()}
        >
          <LuCirclePlus /> Add Block
        </button>
      </div>

      {chapter.blocks.length === 0 && (
        <p className="text-soft text-center my-3">
          This chapter has no content yet. Add HTML, JSON, MCQ or a ready-made lesson block.
        </p>
      )}

      {chapter.blocks.map((sourceBlock, i) => {
        const b = workingBlock?.id === sourceBlock.id ? workingBlock : sourceBlock
        const open = (sectionId = null) =>
          onSelect({ unitId: unit.id, chapterId: chapter.id, blockId: b.id, sectionId }, 'page')
        return (
          <article
            key={b.id}
            id={`blk-${b.id}`}
            data-block-id={b.id}
            className={`chapter-artboard-block blk-${b.type} ${
              selectedBlockId === b.id ? 'is-selected' : ''
            } ${b.visible === false ? 'is-hidden' : ''}`}
            onClick={(e) => {
              if (e.target.closest('.blk-actions, .ws-insert-block')) return
              const clickedSec = sectionIdFromClick(e, b.id)
              open(clickedSec)
            }}
          >
            <button
              type="button"
              className="blk-pill"
              title={`${blockTypeLabel(b.type)}${
                b.visible === false ? ' (hidden from students)' : ''
              }`}
              onClick={(e) => {
                e.stopPropagation()
                open(null)
              }}
            >
              <BlockBadge type={b.type} />
              <b>{blockTypeLabel(b.type)}</b>
              {b.visible === false && <em className="hidden-tag">Hidden</em>}
            </button>
            <span
              className="blk-actions ws-block-acts"
              role="toolbar"
              aria-label={`${blockTypeLabel(b.type)} actions`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="icon-mini"
                onClick={() => act.toggleVisible(b)}
                aria-label={b.visible !== false ? 'Hide block' : 'Show block'}
                title={
                  b.visible !== false
                    ? 'Preview: visible to students (click to hide)'
                    : 'Hidden from students (click to show)'
                }
              >
                {b.visible !== false ? <LuEye /> : <LuEyeOff />}
              </button>
              <button
                type="button"
                className="icon-mini"
                disabled={i === 0}
                onClick={() => act.move('block', chapter.id, i, i - 1)}
                aria-label="Move up"
                title="Move up"
              >
                <LuArrowUp />
              </button>
              <button
                type="button"
                className="icon-mini"
                disabled={i === chapter.blocks.length - 1}
                onClick={() => act.move('block', chapter.id, i, i + 1)}
                aria-label="Move down"
                title="Move down"
              >
                <LuArrowDown />
              </button>
              <button
                type="button"
                className="icon-mini"
                onClick={() => act.duplicate('block', b.id)}
                aria-label="Duplicate block"
                title="Duplicate"
              >
                <LuCopy />
              </button>
              <button
                type="button"
                className="icon-mini danger"
                onClick={() => act.remove('block', b.id)}
                aria-label="Delete block"
                title="Delete"
              >
                <LuTrash2 />
              </button>
            </span>
            <div className="chapter-artboard-content">
              <ChapterBlockContent
                block={b}
                onEditData={onEditData}
                onUploadImage={(file) => onUploadImage?.(file, b.id)}
                editor={selectedBlockId === b.id && renderEditor ? renderEditor(b) : null}
              />
            </div>
            <button
              type="button"
              className="ws-insert-block chapter-insert"
              onClick={(e) => {
                e.stopPropagation()
                onAddBlock(i + 1)
              }}
            >
              <LuCirclePlus /> Insert block after this
            </button>
          </article>
        )
      })}
      <button type="button" className="ws-add-block" onClick={() => onAddBlock()}>
        <LuCirclePlus /> Add Block
      </button>
    </div>
  )
}
