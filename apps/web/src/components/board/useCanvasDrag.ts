import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { MapNode } from '@easy-rss/shared'
import { buildWire, nodeBoxes, nodeSpots } from '@/domain/board'
import type { NodeBox, Point, Size, WireLine } from '@/domain/board'
import { dockSpots } from '@/domain/board-dock'

export const GESTURE = Object.freeze({
  PAN: 'pan',
  MOVE: 'move',
  WIRE: 'wire',
} as const)

export type GestureKind = (typeof GESTURE)[keyof typeof GESTURE]

export interface DragInput {
  readonly stageRef: RefObject<HTMLDivElement | null>
  readonly nodes: readonly MapNode[]
  readonly sizes: Readonly<Record<string, Size>>
  readonly docked: boolean
  readonly pan: Point
  readonly onPan: (next: Point) => void
  readonly onPick: (nodeId: string | null) => void
  readonly onMoveNode: (nodeId: string, spot: Point) => void
  readonly onConnect: (fromId: string, toId: string) => void
}

export interface DragState {
  readonly spots: ReadonlyMap<string, Point>
  readonly boxes: ReadonlyMap<string, NodeBox>
  readonly liveWire: WireLine | null
  readonly moveId: string | null
  readonly panning: boolean
  readonly linking: boolean
  readonly busy: boolean
  readonly startPan: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly startMove: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly startWire: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onMove: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onEnd: (ev: ReactPointerEvent<HTMLDivElement>, cancel: boolean) => void
}

interface ActiveDrag {
  readonly kind: GestureKind
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  readonly origin: Point
  readonly nodeId: string | null
  readonly moved: boolean
}

interface MotionSnap {
  readonly drag: ActiveDrag | null
  readonly moveAt: Point | null
  readonly wireAt: Point | null
}

const IDLE_MOTION: MotionSnap = Object.freeze({
  drag: null,
  moveAt: null,
  wireAt: null,
})

const MOVE_MIN = 5
const MOUSE_KIND = 'mouse'

export function useCanvasDrag(input: DragInput): DragState {
  const [motion, setMotion] = useState<MotionSnap>(IDLE_MOTION)
  const moveId = _activeMoveId(motion.drag)
  const spots = input.docked
    ? dockSpots({ nodes: input.nodes, sizes: input.sizes, moveId, moveAt: motion.moveAt })
    : nodeSpots(input.nodes, moveId, motion.moveAt)
  const boxes = nodeBoxes(input.nodes, spots, input.sizes, input.docked)
  const liveWire = _resolveWire(motion, input.nodes, boxes)

  return {
    spots,
    boxes,
    liveWire,
    moveId,
    panning: Boolean(motion.drag?.kind === GESTURE.PAN && motion.drag.moved),
    linking: motion.drag?.kind === GESTURE.WIRE,
    busy: Boolean(motion.drag?.moved),
    startPan: (ev) => _beginPan(ev, input.pan, setMotion),
    startMove: (id, ev) => _beginMove(id, ev, spots, setMotion),
    startWire: (id, ev) => _beginWire(id, ev, input, setMotion),
    onMove: (ev) => _stepDrag(ev, motion, input, setMotion),
    onEnd: (ev, cancel) => _endDrag(ev, cancel, motion, liveWire, { input, setMotion }),
  }
}

export function toPlanePoint(
  el: HTMLDivElement | null,
  pan: Point,
  clientX: number,
  clientY: number,
): Point {
  const rect = el?.getBoundingClientRect()
  return {
    x: Math.round(clientX - (rect?.left ?? 0) - pan.x),
    y: Math.round(clientY - (rect?.top ?? 0) - pan.y),
  }
}

interface EndCtx {
  readonly input: DragInput
  readonly setMotion: (next: MotionSnap) => void
}

function _activeMoveId(drag: ActiveDrag | null): string | null {
  return drag?.kind === GESTURE.MOVE && drag.moved ? drag.nodeId : null
}

function _resolveWire(
  motion: MotionSnap,
  nodes: readonly MapNode[],
  boxes: ReadonlyMap<string, NodeBox>,
): WireLine | null {
  const fromId = motion.drag?.kind === GESTURE.WIRE ? motion.drag.nodeId : null
  if (!fromId || !motion.wireAt) {
    return null
  }
  return buildWire(fromId, motion.wireAt, nodes, boxes)
}

function _beginPan(
  ev: ReactPointerEvent<HTMLDivElement>,
  pan: Point,
  setMotion: (next: MotionSnap) => void,
): void {
  if (!_isPrimary(ev)) {
    return
  }
  setMotion({
    drag: _makeDrag(GESTURE.PAN, ev, pan, null, false),
    moveAt: null,
    wireAt: null,
  })
}

function _beginMove(
  nodeId: string,
  ev: ReactPointerEvent<HTMLElement>,
  spots: ReadonlyMap<string, Point>,
  setMotion: (next: MotionSnap) => void,
): void {
  if (!_isPrimary(ev)) {
    return
  }
  ev.stopPropagation()
  const origin = spots.get(nodeId) ?? { x: 0, y: 0 }
  setMotion({
    drag: _makeDrag(GESTURE.MOVE, ev, origin, nodeId, false),
    moveAt: origin,
    wireAt: null,
  })
}

function _beginWire(
  nodeId: string,
  ev: ReactPointerEvent<HTMLElement>,
  input: DragInput,
  setMotion: (next: MotionSnap) => void,
): void {
  if (!_isPrimary(ev)) {
    return
  }
  const cursor = toPlanePoint(input.stageRef.current, input.pan, ev.clientX, ev.clientY)
  _capture(input.stageRef.current, ev.pointerId)
  input.onPick(nodeId)
  setMotion({
    drag: _makeDrag(GESTURE.WIRE, ev, cursor, nodeId, true),
    moveAt: null,
    wireAt: cursor,
  })
}

function _stepDrag(
  ev: ReactPointerEvent<HTMLDivElement>,
  motion: MotionSnap,
  input: DragInput,
  setMotion: (next: MotionSnap) => void,
): void {
  const drag = motion.drag
  if (!drag || drag.pointerId !== ev.pointerId) {
    return
  }
  const dx = ev.clientX - drag.startX
  const dy = ev.clientY - drag.startY
  if (!drag.moved && Math.hypot(dx, dy) < MOVE_MIN) {
    return
  }
  const nextDrag = drag.moved ? drag : _activateDrag(drag, ev.pointerId, input)
  if (nextDrag.kind === GESTURE.PAN) {
    const nextX = input.docked ? 0 : nextDrag.origin.x + dx
    input.onPan({ x: nextX, y: nextDrag.origin.y + dy })
    if (nextDrag !== drag) {
      setMotion({ ...motion, drag: nextDrag })
    }
    return
  }
  if (nextDrag.kind === GESTURE.MOVE) {
    setMotion({
      drag: nextDrag,
      moveAt: { x: nextDrag.origin.x + dx, y: nextDrag.origin.y + dy },
      wireAt: null,
    })
    return
  }
  setMotion({
    drag: nextDrag,
    moveAt: null,
    wireAt: toPlanePoint(input.stageRef.current, input.pan, ev.clientX, ev.clientY),
  })
}

function _endDrag(
  ev: ReactPointerEvent<HTMLDivElement>,
  cancel: boolean,
  motion: MotionSnap,
  liveWire: WireLine | null,
  ctx: EndCtx,
): void {
  const drag = motion.drag
  if (!drag || drag.pointerId !== ev.pointerId) {
    return
  }
  if (!cancel) {
    _commitDrag(drag, motion.moveAt, liveWire, ctx.input)
  }
  ctx.setMotion(IDLE_MOTION)
}

function _makeDrag(
  kind: GestureKind,
  ev: ReactPointerEvent<HTMLElement>,
  origin: Point,
  nodeId: string | null,
  moved: boolean,
): ActiveDrag {
  return {
    kind,
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    origin,
    nodeId,
    moved,
  }
}

function _activateDrag(drag: ActiveDrag, pointerId: number, input: DragInput): ActiveDrag {
  _capture(input.stageRef.current, pointerId)
  if (drag.nodeId) {
    input.onPick(drag.nodeId)
  }
  return { ...drag, moved: true }
}

function _commitDrag(
  drag: ActiveDrag,
  moveAt: Point | null,
  liveWire: WireLine | null,
  input: DragInput,
): void {
  if (drag.kind === GESTURE.PAN && !drag.moved) {
    input.onPick(null)
    return
  }
  if (drag.kind === GESTURE.MOVE && drag.nodeId) {
    if (drag.moved && moveAt) {
      input.onMoveNode(drag.nodeId, moveAt)
      return
    }
    input.onPick(drag.nodeId)
    return
  }
  if (drag.kind === GESTURE.WIRE && liveWire?.toId) {
    input.onConnect(liveWire.fromId, liveWire.toId)
  }
}

function _isPrimary(ev: ReactPointerEvent<HTMLElement>): boolean {
  return ev.isPrimary && (ev.pointerType !== MOUSE_KIND || ev.button === 0)
}

function _capture(el: HTMLDivElement | null, pointerId: number): void {
  if (!el) {
    return
  }
  try {
    el.setPointerCapture(pointerId)
  } catch {
    // 合成测试事件缺少活动指针时静默跳过
  }
}
