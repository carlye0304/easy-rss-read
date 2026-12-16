import { Fragment, useEffect, useRef } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { ArrowLeftRight, CheckSquare, ChevronRight, FolderKanban, ListTree, Network, Plus } from 'lucide-react'
import { SHEET_VIEW } from '@/domain/route'
import type { SheetView } from '@/domain/route'
import type { CrumbItem } from '@/domain/tree/forest'

export interface SheetToolsProps {
  readonly view: SheetView
  readonly multi: boolean
  readonly nudged: boolean
  readonly crumbs: readonly CrumbItem[]
  readonly onView: (next: SheetView) => void
  readonly onFlipSide?: () => void
  readonly onAutoGroup: () => void
  readonly onToggleMulti: () => void
  readonly onNewTopic: () => void
  readonly onCrumb: (nodeId: string | null) => void
}

interface SegStyle extends CSSProperties {
  readonly '--index'?: number
}

const ICON_SIZE = 20
const MAX_SCROLL_X = 10_000
const CLS_NUDGE = 'is-nudge'
const ROOT_KEY = 'root'

export function SheetTools(props: SheetToolsProps): ReactElement {
  return (
    <>
      <div className="board-tools">
        <ViewSwitch view={props.view} onView={props.onView} />
        {props.onFlipSide ? (
          <button type="button" aria-label="Swap split side" onClick={props.onFlipSide}>
            <ArrowLeftRight size={ICON_SIZE} />
          </button>
        ) : null}
        <button
          type="button"
          className={props.nudged ? CLS_NUDGE : undefined}
          aria-label="Group by article"
          onClick={props.onAutoGroup}
        >
          <FolderKanban size={ICON_SIZE} />
        </button>
        <button
          type="button"
          data-act="multi"
          aria-label="Select nodes"
          aria-pressed={props.multi}
          onClick={props.onToggleMulti}
        >
          <CheckSquare size={ICON_SIZE} />
        </button>
        <button type="button" aria-label="New topic" onClick={props.onNewTopic}>
          <Plus size={ICON_SIZE} />
        </button>
      </div>
      <CrumbNav crumbs={props.crumbs} onCrumb={props.onCrumb} />
    </>
  )
}

function ViewSwitch({
  view,
  onView,
}: {
  readonly view: SheetView
  readonly onView: (next: SheetView) => void
}): ReactElement {
  const isOutline = view === SHEET_VIEW.OUTLINE
  const segStyle: SegStyle = { '--index': isOutline ? 1 : 0 }
  return (
    <div className="board-seg" style={segStyle}>
      <i className="board-slider" aria-hidden="true" />
      <button
        type="button"
        aria-label="Mind map"
        aria-pressed={!isOutline}
        onClick={() => onView(SHEET_VIEW.MAP)}
      >
        <Network size={ICON_SIZE} />
      </button>
      <button
        type="button"
        aria-label="Outline"
        aria-pressed={isOutline}
        onClick={() => onView(SHEET_VIEW.OUTLINE)}
      >
        <ListTree size={ICON_SIZE} />
      </button>
    </div>
  )
}

function CrumbNav({
  crumbs,
  onCrumb,
}: {
  readonly crumbs: readonly CrumbItem[]
  readonly onCrumb: (nodeId: string | null) => void
}): ReactElement | null {
  const navRef = useRef<HTMLElement | null>(null)
  const tailId = crumbs.at(-1)?.id ?? ''

  useEffect(() => {
    if (navRef.current) {
      navRef.current.scrollLeft = MAX_SCROLL_X
    }
  }, [tailId, crumbs.length])

  if (crumbs.length <= 1) {
    return null
  }

  return (
    <nav ref={navRef} className="board-crumbs" aria-label="Focus">
      {crumbs.map((item, idx) => (
        <Fragment key={item.id ?? ROOT_KEY}>
          {idx > 0 ? <ChevronRight className="board-crumb-sep" aria-hidden="true" /> : null}
          <button type="button" aria-label={item.label} onClick={() => onCrumb(item.id)}>
            <span className="board-ell" data-content="">
              {item.label}
            </span>
          </button>
        </Fragment>
      ))}
    </nav>
  )
}
