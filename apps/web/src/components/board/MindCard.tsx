import { useEffect, useLayoutEffect, useRef } from 'react'
import type {
  CSSProperties,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  RefObject,
} from 'react'
import type { Anchor, MapNode } from '@easy-rss/shared'
import { FrameBoxIcon } from '@/components/board/BoardGlyphs'
import {
  CollapsePill,
  InlineEditor,
  MountBadges,
  OriginDots,
  buildNodeClass,
} from '@/components/board/NodeParts'
import type { EditValues, NodeVisual } from '@/components/board/NodeParts'
import { cardView, nodeOrigins, tagVar } from '@/domain/board'
import type { NodeSpot } from '@/domain/tree/layout'

export type { EditValues, NodeVisual }

export interface NodeActions {
  readonly onPick: (nodeId: string, additive: boolean) => void
  readonly onStartDrag: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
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

const FRAME_ICON = 16
const PX = 'px'
const RESIZE_OBS = 'ResizeObserver'

export function MindCard({ spot, state, actions }: MindCardProps): ReactElement {
  const { node } = spot
  const boxRef = useRef<HTMLDivElement | null>(null)
  const info = cardView(node)
  useCardHeight(boxRef, node.id, spot.frameHead || state.editing, actions.onHeight)

  const onClick = (ev: MouseEvent<HTMLDivElement>): void => {
    ev.stopPropagation()
    if (!state.editing) {
      actions.onPick(node.id, ev.shiftKey || ev.metaKey)
    }
  }

  return (
    <div
      ref={boxRef}
      id={`node-${node.id}`}
      data-node-id={node.id}
      role="treeitem"
      tabIndex={state.focusTab ? 0 : -1}
      aria-level={spot.depth + 1}
      aria-selected={state.chosen}
      aria-expanded={spot.hidden > 0 ? !node.collapsed : undefined}
      aria-label={info.title}
      className={buildNodeClass(state, { frameHead: spot.frameHead })}
      style={_cardStyle(spot, state.shiftY)}
      onClick={onClick}
      onPointerDown={(ev) => (!state.editing ? actions.onStartDrag(node.id, ev) : undefined)}
      onDoubleClick={(ev) => {
        ev.stopPropagation()
        actions.onStartEdit(node.id)
      }}
    >
      <CardInner spot={spot} node={node} editing={state.editing} actions={actions} />
      <MountBadges mounted={state.mounted} chosen={state.chosen} />
    </div>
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
      <InlineEditor
        init={{ title: node.cardTitle || info.title, note: node.note, tagColor: node.tagColor }}
        onSave={(vals) => actions.onSaveEdit(node.id, vals)}
        onCancel={actions.onStopEdit}
      />
    )
  }
  if (spot.frameHead) {
    return (
      <>
        <FrameBoxIcon size={FRAME_ICON} />
        <h3 data-content="">{info.title}</h3>
        <CollapsePill
          closed={node.collapsed}
          hidden={spot.hidden}
          onFold={() => actions.onFold(node.id)}
        />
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
      <h3 data-content="">{info.title}</h3>
      {info.copy ? (
        <p className="board-copy" data-content="" title={info.copy}>
          {info.copy}
        </p>
      ) : null}
      {note ? (
        <p className="board-note" data-content="">
          {note}
        </p>
      ) : null}
      <OriginDots items={origins} onOpenSrc={actions.onOpenSrc} />
      <CollapsePill
        closed={node.collapsed}
        hidden={spot.hidden}
        onFold={() => actions.onFold(node.id)}
      />
      <WirePort nodeId={node.id} onStartWire={actions.onStartWire} />
    </>
  )
}

interface WirePortProps {
  readonly nodeId: string
  readonly onStartWire: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
}

function WirePort({ nodeId, onStartWire }: WirePortProps): ReactElement {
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
  reportRef.current = onHeight

  useLayoutEffect(() => {
    if (skip || !ref.current) {
      return
    }
    const h = Math.round(ref.current.offsetHeight)
    if (h > 0) {
      reportRef.current(nodeId, h)
    }
  }, [ref, nodeId, skip])

  useEffect(() => {
    const el = ref.current
    if (skip || !el || !(RESIZE_OBS in globalThis)) {
      return undefined
    }
    const obs = new ResizeObserver(() => {
      const h = Math.round(el.offsetHeight)
      if (h > 0) {
        reportRef.current(nodeId, h)
      }
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [ref, nodeId, skip])
}

function _cardStyle(spot: NodeSpot, shiftY: number): CardStyle {
  return {
    left: `${String(spot.x)}${PX}`,
    top: `${String(spot.y)}${PX}`,
    width: `${String(spot.w)}${PX}`,
    translate: shiftY !== 0 ? `0 ${String(shiftY)}${PX}` : undefined,
    '--tag': tagVar(spot.node.tagColor, spot.node.color),
  }
}
