import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  RefObject,
} from 'react'
import { Inbox } from 'lucide-react'
import type { MapEdge, MapNode } from '@easy-rss/shared'
import { BoardEdges } from '@/components/board/BoardEdges'
import { BoardNode } from '@/components/board/BoardNode'
import { NodeTools } from '@/components/board/NodeTools'
import { toPlanePoint, useCanvasDrag } from '@/components/board/useCanvasDrag'
import type { DragState } from '@/components/board/useCanvasDrag'
import { buildEdges, countInbox, toolsSpot } from '@/domain/board'
import type { Point, Size } from '@/domain/board'

export interface BoardCanvasProps {
  readonly nodes: readonly MapNode[]
  readonly edges: readonly MapEdge[]
  readonly selectedId: string | null
  readonly editingId: string | null
  readonly docked: boolean
  readonly pan: Point
  readonly onPan: (next: Point) => void
  readonly onViewResize: (size: Size) => void
  readonly onPick: (nodeId: string | null) => void
  readonly onMoveNode: (nodeId: string, spot: Point) => void
  readonly onConnect: (fromId: string, toId: string) => void
  readonly onDropEdge: (edgeId: string) => void
  readonly onAddAt: (spot: Point) => void
  readonly onStartEdit: (nodeId: string) => void
  readonly onSaveEdit: (nodeId: string, text: string) => void
  readonly onStopEdit: () => void
  readonly onToCard: (nodeId: string) => void
  readonly onOpenSrc: (node: MapNode) => void
  readonly onDelete: (nodeId: string) => void
}

interface StagePlaneProps {
  readonly props: BoardCanvasProps
  readonly drag: DragState
  readonly onMeasure: (nodeId: string, size: Size) => void
}

interface GridStyle extends CSSProperties {
  readonly '--pan-x'?: string
  readonly '--pan-y'?: string
}

const PX = 'px'
const TOPIC_OFFSET_X = 96
const TOPIC_OFFSET_Y = 24
const RESIZE_KEY = 'ResizeObserver'

export function BoardCanvas(props: BoardCanvasProps): ReactElement {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [sizes, setSizes] = useState<Readonly<Record<string, Size>>>({})
  useStageSize(stageRef, props.onViewResize)

  const onMeasure = useCallback((nodeId: string, next: Size): void => {
    setSizes((prev) => (_sameSize(prev[nodeId], next) ? prev : { ...prev, [nodeId]: next }))
  }, [])

  const drag = useCanvasDrag({
    stageRef,
    nodes: props.nodes,
    sizes,
    docked: props.docked,
    pan: props.pan,
    onPan: props.onPan,
    onPick: props.onPick,
    onMoveNode: props.onMoveNode,
    onConnect: props.onConnect,
  })

  return (
    <div
      ref={stageRef}
      className="map-canvas"
      data-panning={drag.panning || undefined}
      data-linking={drag.linking || undefined}
      style={_gridStyle(props.pan)}
      onPointerDown={drag.startPan}
      onPointerMove={drag.onMove}
      onPointerUp={(ev) => drag.onEnd(ev, false)}
      onPointerCancel={(ev) => drag.onEnd(ev, true)}
      onDoubleClick={(ev) => _doubleStage(ev, stageRef.current, props.pan, props.onAddAt)}
      onWheel={(ev) => props.onPan({ x: props.docked ? 0 : props.pan.x - ev.deltaX, y: props.pan.y - ev.deltaY })}
    >
      {props.nodes.length === 0 ? <div className="map-ghost" data-empty="1" aria-hidden="true" /> : null}
      <StagePlane props={props} drag={drag} onMeasure={onMeasure} />
    </div>
  )
}

function StagePlane({ props, drag, onMeasure }: StagePlaneProps): ReactElement {
  const edgeLines = buildEdges(props.nodes, props.edges, drag.boxes, props.docked)
  const active = props.nodes.find((item) => item.id === props.selectedId) ?? null
  const activeBox = active ? drag.boxes.get(active.id) : undefined
  const showTools = Boolean(active && activeBox && !drag.busy && props.editingId !== active.id)
  const inboxTotal = countInbox(props.nodes)

  return (
    <div className="map-plane" style={_planeStyle(props.pan)}>
      {inboxTotal > 0 ? (
        <div className="map-inbox" aria-label="Inbox">
          <Inbox size={15} strokeWidth={1.75} />
          <span>{inboxTotal}</span>
        </div>
      ) : null}
      <BoardEdges edges={edgeLines} wire={drag.liveWire} onDropEdge={props.onDropEdge} />
      {props.nodes.map((node) => (
        <BoardNode
          key={node.id}
          node={node}
          spot={drag.spots.get(node.id) ?? { x: node.x, y: node.y }}
          selected={node.id === props.selectedId}
          editing={node.id === props.editingId}
          dragging={node.id === drag.moveId}
          target={node.id === drag.liveWire?.toId}
          onStartMove={drag.startMove}
          onStartWire={drag.startWire}
          onStartEdit={props.onStartEdit}
          onSaveEdit={props.onSaveEdit}
          onStopEdit={props.onStopEdit}
          onOpenSrc={props.onOpenSrc}
          onMeasure={onMeasure}
        />
      ))}
      {showTools && active && activeBox ? (
        <NodeTools
          node={active}
          spot={toolsSpot(activeBox)}
          onToCard={() => props.onToCard(active.id)}
          onOpenSrc={() => props.onOpenSrc(active)}
          onDelete={() => props.onDelete(active.id)}
        />
      ) : null}
    </div>
  )
}

function useStageSize(
  stageRef: RefObject<HTMLDivElement | null>,
  onResize: (size: Size) => void,
): void {
  const fnRef = useRef(onResize)
  fnRef.current = onResize

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) {
      return
    }
    const report = (): void => {
      fnRef.current({ w: el.clientWidth, h: el.clientHeight })
    }
    report()
    if (!(RESIZE_KEY in globalThis)) {
      return
    }
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [stageRef])
}

function _doubleStage(
  ev: ReactMouseEvent<HTMLDivElement>,
  stage: HTMLDivElement | null,
  pan: Point,
  onAddAt: (spot: Point) => void,
): void {
  if (!_isEmptyTarget(ev)) {
    return
  }
  const at = toPlanePoint(stage, pan, ev.clientX, ev.clientY)
  onAddAt({ x: at.x - TOPIC_OFFSET_X, y: at.y - TOPIC_OFFSET_Y })
}

function _isEmptyTarget(ev: ReactMouseEvent<HTMLDivElement>): boolean {
  if (ev.target === ev.currentTarget) {
    return true
  }
  return ev.target instanceof HTMLElement && Boolean(ev.target.dataset.empty)
}

function _sameSize(prev: Size | undefined, next: Size): boolean {
  return Boolean(prev && prev.w === next.w && prev.h === next.h)
}

function _planeStyle(pan: Point): CSSProperties {
  return {
    transform: `translate3d(${String(pan.x)}${PX}, ${String(pan.y)}${PX}, 0)`,
  }
}

function _gridStyle(pan: Point): GridStyle {
  return {
    '--pan-x': `${String(pan.x)}${PX}`,
    '--pan-y': `${String(pan.y)}${PX}`,
  }
}
