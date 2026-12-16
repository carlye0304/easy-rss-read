import { memo, useEffect, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent as ReactPointerEvent, ReactElement, RefObject } from 'react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { Anchor, MapNode } from '@easy-rss/shared'
import { CardTextEditor } from '@/components/board/live/CardTextEditor'
import { CollapsePill, MountBadges, OriginDots, buildNodeClass } from '@/components/board/NodeParts'
import type { EditValues, NodeVisual } from '@/components/board/NodeParts'
import { cardView, nodeOrigins, tagVar } from '@/domain/board'
import type { NodeBox } from '@/domain/board'
import { RESIZE_DIR } from '@/domain/tree/guides'
import type { ResizeDir } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'

export type { EditValues, NodeVisual }

export interface NodeActions {
  readonly onPick: (nodeId: string, additive: boolean) => void
  readonly onStartDrag: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onResizeDown?: (nodeId: string, dir: ResizeDir, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onResetSize?: (nodeId: string) => void
  readonly onStartWire: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onFold: (nodeId: string) => void
  readonly onOpenSrc: (anchor: Anchor) => void
  readonly onStartEdit: (nodeId: string) => void
  readonly onSaveEdit: (nodeId: string, vals: EditValues) => void
  readonly onStopEdit: () => void
  readonly onHeight: (nodeId: string, height: number) => void
}

export interface MindCardProps {
  readonly spot: NodeSpot
  readonly state: NodeVisual
  readonly actions: NodeActions
}

interface CardStyle extends CSSProperties {
  readonly '--tag'?: string
}

const PX = 'px'
const RESIZE_OBS = 'ResizeObserver'
const CORNERS: readonly ResizeDir[] = Object.freeze([RESIZE_DIR.NW, RESIZE_DIR.NE, RESIZE_DIR.SW, RESIZE_DIR.SE])
const obsHandlers = new WeakMap<Element, () => void>()
let sharedObs: ResizeObserver | null = null

export const MindCard = memo(function MindCardInner({ spot, state, actions }: MindCardProps): ReactElement {
  const { node } = spot
  const boxRef = useRef<HTMLDivElement | null>(null)
  const info = cardView(node)
  useCardHeight(boxRef, node.id, _skipMeasure(spot, state), actions.onHeight)
  const box: NodeBox = { x: spot.x, y: spot.y, w: spot.w, h: spot.h }
  const handles = _showHandles(spot, state, actions)

  return (
    <div
      ref={boxRef}
      id={`node-${node.id}`}
      data-node-id={node.id}
      data-shape={spot.frameHead ? undefined : node.shape}
      role="treeitem"
      tabIndex={state.focusTab ? 0 : -1}
      aria-level={spot.depth + 1}
      aria-selected={state.chosen}
      aria-expanded={spot.hidden > 0 ? !node.collapsed : undefined}
      aria-label={info.title || info.copy}
      className={buildNodeClass(state, { frameHead: spot.frameHead })}
      style={_cardStyle(spot, box, state.shiftY, state.editing)}
      onClick={(ev: MouseEvent<HTMLDivElement>) => {
        ev.stopPropagation()
        if (!state.editing) {
          ev.currentTarget.focus({ preventScroll: true })
          actions.onPick(node.id, ev.shiftKey || ev.metaKey)
        }
      }}
      onPointerDown={(ev) => (!state.editing ? actions.onStartDrag(node.id, ev) : undefined)}
      onDoubleClick={(ev) => {
        ev.stopPropagation()
        actions.onStartEdit(node.id)
      }}
    >
      {!spot.frameHead && node.shape === NODE_SHAPE.DIAMOND ? <DiamondBg /> : null}
      <CardInner spot={spot} node={node} editing={state.editing} actions={actions} />
      <MountBadges chosen={state.ticked} />
      {handles && actions.onResizeDown ? (
        <ResizeHandles nodeId={node.id} onDown={actions.onResizeDown} onReset={actions.onResetSize} />
      ) : null}
    </div>
  )
}, _sameCard)

function _sameCard(prev: MindCardProps, next: MindCardProps): boolean {
  return prev.actions === next.actions && _sameSpot(prev.spot, next.spot) && _sameVis(prev.state, next.state)
}

function _sameSpot(a: NodeSpot, b: NodeSpot): boolean {
  if (a === b) {
    return true
  }
  const sameBox = a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
  const sameMeta = a.depth === b.depth && a.frameHead === b.frameHead && a.kids === b.kids && a.hidden === b.hidden
  return a.node === b.node && sameBox && sameMeta
}

function _sameVis(a: NodeVisual, b: NodeVisual): boolean {
  const core = a.chosen === b.chosen && a.mounted === b.mounted && a.ticked === b.ticked && a.editing === b.editing
  return core && a.dragging === b.dragging && a.nestTarget === b.nestTarget && a.pulsed === b.pulsed && a.shiftY === b.shiftY && a.focusTab === b.focusTab
}

function _skipMeasure(spot: NodeSpot, state: NodeVisual): boolean {
  return spot.frameHead || state.editing || spot.node.h !== null
}

function _showHandles(spot: NodeSpot, state: NodeVisual, actions: NodeActions): boolean {
  return state.chosen && !state.ticked && !state.editing && !spot.frameHead && Boolean(actions.onResizeDown)
}

function DiamondBg(): ReactElement {
  return (
    <svg className="diamond-bg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="50,1.5 98.5,50 50,98.5 1.5,50" />
    </svg>
  )
}

interface HandleProps {
  readonly nodeId: string
  readonly onDown: (id: string, dir: ResizeDir, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onReset?: (id: string) => void
}

function ResizeHandles({ nodeId, onDown, onReset }: HandleProps): ReactElement {
  return (
    <>
      {CORNERS.map((dir) => (
        <i
          key={dir}
          className={`node-handle is-${dir}`}
          data-resize={dir}
          aria-hidden="true"
          onPointerDown={(ev) => { onDown(nodeId, dir, ev) }}
          onClick={(ev) => { ev.stopPropagation() }}
          onDoubleClick={(ev) => {
            ev.stopPropagation()
            onReset?.(nodeId)
          }}
        />
      ))}
    </>
  )
}

interface CardInnerProps {
  readonly spot: NodeSpot
  readonly node: MapNode
  readonly editing: boolean
  readonly actions: NodeActions
}

function CardInner({ spot, node, editing, actions }: CardInnerProps): ReactElement {
  const info = cardView(node)
  if (editing) {
    return (
      <CardTextEditor
        init={{ title: node.cardTitle || info.title, note: node.note, tagColor: node.tagColor }}
        onSave={(vals) => actions.onSaveEdit(node.id, vals)}
        onCancel={actions.onStopEdit}
      />
    )
  }
  if (spot.frameHead) {
    return (
      <>
        <h3 data-content="">{info.title}</h3>
        <CollapsePill closed={node.collapsed} hidden={spot.hidden} onFold={() => actions.onFold(node.id)} />
      </>
    )
  }
  return <FullCardBody spot={spot} node={node} actions={actions} />
}

function FullCardBody({ spot, node, actions }: Omit<CardInnerProps, 'editing'>): ReactElement {
  const info = cardView(node)
  const origins = nodeOrigins(node)
  const note = node.note.trim()
  return (
    <>
      {info.title ? <h3 data-content="">{info.title}</h3> : null}
      {info.copy ? (
        <p className="board-copy" data-lead={!info.title || undefined} data-content="" title={info.copy}>
          {info.copy}
        </p>
      ) : null}
      {note ? <p className="board-note" data-content="">{note}</p> : null}
      <OriginDots items={origins} onOpenSrc={actions.onOpenSrc} />
      <CollapsePill closed={node.collapsed} hidden={spot.hidden} onFold={() => actions.onFold(node.id)} />
      <WirePort nodeId={node.id} onStartWire={actions.onStartWire} />
    </>
  )
}

function WirePort({
  nodeId,
  onStartWire,
}: {
  readonly nodeId: string
  readonly onStartWire: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
}): ReactElement {
  return (
    <button
      type="button"
      className="board-wire-port"
      aria-label="Link relation"
      onPointerDown={(ev) => {
        ev.stopPropagation()
        onStartWire(nodeId, ev)
      }}
      onClick={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
    >
      <i className="board-wire-dot" aria-hidden="true" />
    </button>
  )
}

function useCardHeight(
  ref: RefObject<HTMLDivElement | null>,
  nodeId: string,
  skip: boolean,
  onHeight: (id: string, h: number) => void,
): void {
  const reportRef = useRef(onHeight)
  const lastHRef = useRef(0)
  reportRef.current = onHeight

  useLayoutEffect(() => {
    if (!skip && ref.current) {
      _emitHeight(ref.current, nodeId, lastHRef, reportRef.current)
    }
  }, [ref, nodeId, skip])

  useEffect(() => {
    const el = ref.current
    const obs = skip || !el ? null : _getSharedObs()
    if (!el || !obs) {
      return undefined
    }
    obsHandlers.set(el, () => _emitHeight(el, nodeId, lastHRef, reportRef.current))
    obs.observe(el)
    return () => {
      obsHandlers.delete(el)
      obs.unobserve(el)
    }
  }, [ref, nodeId, skip])
}

function _getSharedObs(): ResizeObserver | null {
  if (sharedObs || !(RESIZE_OBS in globalThis)) {
    return sharedObs
  }
  sharedObs = new ResizeObserver((entries) => {
    for (const entry of entries) {
      obsHandlers.get(entry.target)?.()
    }
  })
  return sharedObs
}

function _emitHeight(
  el: HTMLDivElement,
  nodeId: string,
  lastHRef: { current: number },
  report: (id: string, h: number) => void,
): void {
  const h = Math.round(el.offsetHeight)
  if (h > 0 && h !== lastHRef.current) {
    lastHRef.current = h
    report(nodeId, h)
  }
}

function _cardStyle(spot: NodeSpot, box: NodeBox, shiftY: number, editing: boolean): CardStyle {
  const fixedH = spot.node.h !== null || box.h !== spot.h
  const height = !spot.frameHead && fixedH ? `${String(box.h)}${PX}` : undefined
  const minHeight = !spot.frameHead && !fixedH && editing ? `${String(box.h)}${PX}` : undefined
  return {
    left: `${String(box.x)}${PX}`,
    top: `${String(box.y)}${PX}`,
    width: `${String(box.w)}${PX}`,
    height,
    minHeight,
    translate: shiftY !== 0 ? `0 ${String(shiftY)}${PX}` : undefined,
    '--tag': tagVar(spot.node.tagColor, spot.node.color),
  }
}
