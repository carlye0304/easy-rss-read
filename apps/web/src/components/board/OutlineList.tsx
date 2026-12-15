import type {
  CSSProperties,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  RefObject,
} from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import type { Anchor } from '@easy-rss/shared'
import { FrameBoxIcon, GripDotsIcon } from '@/components/board/BoardGlyphs'
import {
  InlineEditor,
  LABEL_COLLAPSE,
  LABEL_EXPAND,
  MountBadges,
  OriginDots,
  buildNodeClass,
} from '@/components/board/NodeParts'
import type { DotStyle, EditValues, NodeVisual } from '@/components/board/NodeParts'
import { cardView, nodeOrigins, tagVar } from '@/domain/board'
import type { FlatRow } from '@/domain/tree/forest'

export interface OutlineActions {
  readonly onPick: (nodeId: string, additive: boolean) => void
  readonly onRowDown: (nodeId: string, fromGrip: boolean, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onFold: (nodeId: string) => void
  readonly onOpenSrc: (anchor: Anchor) => void
  readonly onStartEdit: (nodeId: string) => void
  readonly onSaveEdit: (nodeId: string, vals: EditValues) => void
  readonly onStopEdit: () => void
  readonly onNewTopic: () => void
}

export interface OutlineListProps {
  readonly title: string
  readonly compact: boolean
  readonly canvasWidth: number
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly rows: readonly FlatRow[]
  readonly swipeOf: (nodeId: string) => number
  readonly visualOf: (nodeId: string) => NodeVisual
  readonly actions: OutlineActions
  readonly onClearSel: () => void
}

interface RowStyle extends CSSProperties {
  readonly '--indent'?: string
  readonly '--level'?: string
  readonly '--tag'?: string
}

interface RowPos {
  readonly tagColor: string
  readonly color: string
  readonly indent: number
  readonly unit: number
  readonly swipeX: number
  readonly shiftY: number
}

const NARROW_W = 540
const LEVEL_WIDE = 30
const LEVEL_NARROW = 20
const KEEP_CONTENT_W = 270
const MIN_MAX_INDENT = 20
const DEF_MAX_INDENT = 240
const ICON_SM = 16
const GRIP_SIZE = 20
const EMPTY_ICON = 24
const PX = 'px'

export function OutlineList(props: OutlineListProps): ReactElement {
  const narrow = props.compact || (props.canvasWidth > 0 && props.canvasWidth < NARROW_W)
  const unit = narrow ? LEVEL_NARROW : LEVEL_WIDE
  const maxIndent = props.canvasWidth > 0
    ? Math.max(MIN_MAX_INDENT, props.canvasWidth - KEEP_CONTENT_W)
    : DEF_MAX_INDENT

  return (
    <div ref={props.canvasRef} className="board-canvas is-list" onClick={props.onClearSel}>
      <div
        ref={props.worldRef}
        className="board-world"
        role="tree"
        aria-label={props.title}
        aria-multiselectable="true"
      >
        {props.rows.map((row) => (
          <OutlineRow
            key={row.node.id}
            row={row}
            unit={unit}
            maxIndent={maxIndent}
            swipeX={props.swipeOf(row.node.id)}
            state={props.visualOf(row.node.id)}
            actions={props.actions}
          />
        ))}
      </div>
      {props.rows.length === 0 ? (
        <div className="board-empty">
          <button type="button" aria-label="New topic" onClick={props.actions.onNewTopic}>
            <Plus size={EMPTY_ICON} />
          </button>
        </div>
      ) : null}
    </div>
  )
}

interface OutlineRowProps {
  readonly row: FlatRow
  readonly unit: number
  readonly maxIndent: number
  readonly swipeX: number
  readonly state: NodeVisual
  readonly actions: OutlineActions
}

function OutlineRow(props: OutlineRowProps): ReactElement {
  const { row, state, actions } = props
  const { node } = row
  const info = cardView(node)
  const indent = Math.min(row.depth * props.unit, props.maxIndent)
  const pos: RowPos = {
    tagColor: node.tagColor,
    color: node.color,
    indent,
    unit: props.unit,
    swipeX: props.swipeX,
    shiftY: state.shiftY,
  }

  const onClick = (ev: MouseEvent<HTMLDivElement>): void => {
    ev.stopPropagation()
    if (!state.editing) {
      actions.onPick(node.id, ev.shiftKey || ev.metaKey)
    }
  }

  return (
    <div
      id={`node-${node.id}`}
      data-node-id={node.id}
      role="treeitem"
      tabIndex={state.focusTab ? 0 : -1}
      aria-level={row.depth + 1}
      aria-selected={state.chosen}
      aria-expanded={row.hidden > 0 ? !node.collapsed : undefined}
      aria-label={info.title || info.copy}
      className={buildNodeClass(state, { line: true })}
      style={_buildRowStyle(pos)}
      onClick={onClick}
      onPointerDown={(ev) => (!state.editing ? actions.onRowDown(node.id, false, ev) : undefined)}
      onDoubleClick={(ev) => {
        ev.stopPropagation()
        actions.onStartEdit(node.id)
      }}
    >
      <i className="board-guide" aria-hidden="true" />
      <RowDisclosure row={row} onFold={actions.onFold} />
      <RowLead isFrame={node.isFrame} tag={tagVar(node.tagColor, node.color)} />
      <RowBody row={row} editing={state.editing} actions={actions} />
      <MountBadges chosen={state.ticked} />
    </div>
  )
}

function RowDisclosure({
  row,
  onFold,
}: {
  readonly row: FlatRow
  readonly onFold: (id: string) => void
}): ReactElement {
  if (row.hidden <= 0) {
    return <i className="board-symbol" aria-hidden="true" />
  }
  const closed = row.node.collapsed
  return (
    <button
      type="button"
      className="board-disclosure"
      aria-label={closed ? LABEL_EXPAND : LABEL_COLLAPSE}
      onPointerDown={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
      onClick={(ev) => {
        ev.stopPropagation()
        onFold(row.node.id)
      }}
    >
      {closed ? <ChevronRight size={ICON_SM} /> : <ChevronDown size={ICON_SM} />}
    </button>
  )
}

function RowLead({ isFrame, tag }: { readonly isFrame: boolean; readonly tag: string }): ReactElement {
  if (isFrame) {
    return <FrameBoxIcon size={ICON_SM} />
  }
  const dotStyle: DotStyle = { '--c': tag }
  return <i className="board-dot board-line-dot" style={dotStyle} aria-hidden="true" />
}

interface RowBodyProps {
  readonly row: FlatRow
  readonly editing: boolean
  readonly actions: OutlineActions
}

function RowBody({ row, editing, actions }: RowBodyProps): ReactElement {
  const { node } = row
  const info = cardView(node)
  if (editing) {
    return (
      <div className="board-line-text">
        <InlineEditor
          init={{ title: node.cardTitle || info.title, note: node.note, tagColor: node.tagColor }}
          onSave={(vals) => actions.onSaveEdit(node.id, vals)}
          onCancel={actions.onStopEdit}
        />
      </div>
    )
  }
  const heading = info.title || info.copy
  const showSub = Boolean(info.subline) && info.subline !== heading
  return (
    <>
      <div className="board-line-text">
        <h3 data-content="">{heading}</h3>
        {showSub ? (
          <small className="board-ell" data-content="">
            {info.subline}
          </small>
        ) : null}
      </div>
      {row.hidden > 0 ? (
        <span className="board-count">{node.collapsed ? `+${String(row.hidden)}` : row.kids}</span>
      ) : null}
      <OriginDots items={nodeOrigins(node)} onOpenSrc={actions.onOpenSrc} />
      <RowTrail nodeId={node.id} onRowDown={actions.onRowDown} />
    </>
  )
}

interface RowTrailProps {
  readonly nodeId: string
  readonly onRowDown: (nodeId: string, fromGrip: boolean, ev: ReactPointerEvent<HTMLElement>) => void
}

function RowTrail({ nodeId, onRowDown }: RowTrailProps): ReactElement {
  return (
    <i
      className="board-grip"
      aria-hidden="true"
      onPointerDown={(ev) => {
        ev.stopPropagation()
        onRowDown(nodeId, true, ev)
      }}
    >
      <GripDotsIcon size={GRIP_SIZE} />
    </i>
  )
}

function _buildRowStyle(pos: RowPos): RowStyle {
  const hasMove = pos.swipeX !== 0 || pos.shiftY !== 0
  return {
    '--indent': `${String(pos.indent)}${PX}`,
    '--level': `${String(pos.unit)}${PX}`,
    '--tag': tagVar(pos.tagColor, pos.color),
    translate: hasMove ? `${String(pos.swipeX)}${PX} ${String(pos.shiftY)}${PX}` : undefined,
  }
}
