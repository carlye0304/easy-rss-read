import type { ReactElement } from 'react'
import { BookOpen, Check, Layers, Network } from 'lucide-react'
import { VIEW_MODE } from '@easy-rss/shared'
import type { ViewMode } from '@easy-rss/shared'
import { MODE_LABEL, MODE_LIST, formatBadge } from '@/domain/nav'
import { boardInk } from '@/domain/theme'

export interface ModeTabsProps {
  readonly mode: ViewMode
  readonly dueCount: number
  readonly doneToday: number
  readonly boardColor: string
  readonly floating?: boolean
  readonly compact?: boolean
  readonly bump?: ViewMode | null
  readonly onSelect: (mode: ViewMode) => void
}

const STROKE = 1.75
const RING_C = 17
const RING_R = 15
const FULL_ARC = 100

export function ModeTabs({
  mode,
  dueCount,
  doneToday,
  boardColor,
  floating,
  compact,
  bump,
  onSelect,
}: ModeTabsProps): ReactElement {
  const total = dueCount + doneToday
  const ratio = total > 0 ? Math.round((doneToday / total) * FULL_ARC) : 0
  return (
    <div
      role="tablist"
      aria-label="Modes"
      className="mode-tabs"
      data-float={floating || undefined}
      data-compact={compact || undefined}
    >
      {MODE_LIST.map((item) => (
        <ModeTab
          key={item}
          item={item}
          selected={item === mode}
          dueCount={dueCount}
          doneAll={dueCount === 0 && doneToday > 0}
          ratio={ratio}
          boardColor={boardColor}
          bumped={bump === item}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

interface ModeTabProps {
  readonly item: ViewMode
  readonly selected: boolean
  readonly dueCount: number
  readonly doneAll: boolean
  readonly ratio: number
  readonly boardColor: string
  readonly bumped: boolean
  readonly onSelect: (mode: ViewMode) => void
}

function ModeTab({
  item,
  selected,
  dueCount,
  doneAll,
  ratio,
  boardColor,
  bumped,
  onSelect,
}: ModeTabProps): ReactElement {
  const badge = item === VIEW_MODE.REVIEW ? formatBadge(dueCount) : ''
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={MODE_LABEL[item]}
      className="mode-tab"
      data-mode={item}
      data-bump={bumped || undefined}
      onClick={() => {
        onSelect(item)
      }}
    >
      <TabGlyph item={item} />
      {item === VIEW_MODE.REVIEW && ratio > 0 ? <TabRing ratio={ratio} /> : null}
      {badge ? (
        <span className="badge" data-bump={bumped || undefined}>{badge}</span>
      ) : null}
      {item === VIEW_MODE.REVIEW && doneAll ? (
        <span className="done-tick" aria-hidden="true">
          <Check size={10} strokeWidth={2.5} />
        </span>
      ) : null}
      {item === VIEW_MODE.BOARD ? (
        <span
          className="board-dot"
          style={{ background: boardInk(boardColor) }}
          aria-hidden="true"
        />
      ) : null}
    </button>
  )
}

function TabGlyph({ item }: { readonly item: ViewMode }): ReactElement {
  if (item === VIEW_MODE.REVIEW) {
    return <Layers size={20} strokeWidth={STROKE} />
  }
  if (item === VIEW_MODE.BOARD) {
    return <Network size={20} strokeWidth={STROKE} />
  }
  return <BookOpen size={20} strokeWidth={STROKE} />
}

function TabRing({ ratio }: { readonly ratio: number }): ReactElement {
  return (
    <svg className="tab-ring" viewBox="0 0 34 34" aria-hidden="true">
      <circle
        cx={RING_C}
        cy={RING_C}
        r={RING_R}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        pathLength={FULL_ARC}
        strokeDasharray={FULL_ARC}
        strokeDashoffset={FULL_ARC - ratio}
      />
    </svg>
  )
}
