import type { RefObject } from 'react'
import type { MapNode } from '@easy-rss/shared'
import type { GhostView, InsertBar } from '@/components/board/DragOverlay'
import type { BoardScene } from '@/components/board/live/BoardScene'
import type { NodeBox, Point } from '@/domain/board'
import { SHEET_VIEW } from '@/domain/route'
import type { SheetView } from '@/domain/route'
import type { MapLayout } from '@/domain/tree/layout'
import { DROP_ZONE, TREE_ACT } from '@/domain/tree/moves'
import type { MoveSlot, TreeAct } from '@/domain/tree/moves'
import { buildRelWire, clampNum, screenToWorld, zoomAround } from '@/domain/tree/viewport'
import type { Viewport, WireLine } from '@/domain/tree/viewport'
import * as hit from '@/views/board/dragHit'
import type { DropHit, GhostAnchor } from '@/views/board/dragHit'
import { findDomNode, readNodeRects } from '@/views/board/flipDom'

export interface DragIn {
  readonly nodes: readonly MapNode[]
  readonly view: SheetView
  readonly multi: boolean
  readonly layout: MapLayout
  readonly getVp: () => Viewport
  readonly liveVp: (next: Viewport) => void
  readonly commitVp: () => void
  readonly scene: BoardScene
  readonly shapeActive: boolean
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly captureFlip: () => void
  readonly onMove: (nodeId: string, slot: MoveSlot) => void
  readonly onStep: (nodeId: string, act: TreeAct) => void
  readonly onWire: (fromId: string, toId: string) => void
  readonly onMarquee: (nodeIds: readonly string[], additive: boolean) => void
  readonly onClearSel: () => void
}

export const MODE_KIND = Object.freeze({
  NODE: 'node',
  SLIDE: 'slide',
  WIRE: 'wire',
  PAN: 'pan',
  MARQUEE: 'marquee',
  PINCH: 'pinch',
} as const)

export type ModeKind = (typeof MODE_KIND)[keyof typeof MODE_KIND]

export interface DragSnap {
  readonly dragId: string | null
  readonly nestId: string | null
  readonly ghost: GhostView | null
  readonly insertBar: InsertBar | null
  readonly shifts: ReadonlyMap<string, number>
  readonly slide: { readonly id: string; readonly dx: number } | null
  readonly wire: WireLine | null
  readonly marquee: NodeBox | null
  readonly panning: boolean
}

export interface Session {
  kind: ModeKind
  pointerId: number
  start: Point
  active: boolean
  nodeId: string
  panOrigin: Viewport
  hostRect: DOMRect | null
  targets: Map<string, DOMRect>
  anchor: GhostAnchor | null
  hit: DropHit | null
  wire: WireLine | null
  slideDx: number
  pinchDist: number
  additive: boolean
  picked: string[]
  timer: ReturnType<typeof setTimeout> | null
}

const EMPTY_SHIFTS: ReadonlyMap<string, number> = new Map()
const MIN_MOVE_PX = 5
const SLIDE_COMMIT_PX = 44
const SLIDE_MAX_PX = 64
const HALF = 0.5
const CLS_PAN = 'is-panning'

export const IDLE_DRAG: DragSnap = Object.freeze({
  dragId: null,
  nestId: null,
  ghost: null,
  insertBar: null,
  shifts: EMPTY_SHIFTS,
  slide: null,
  wire: null,
  marquee: null,
  panning: false,
})

export function makeSession(kind: ModeKind, pointerId: number, start: Point, nodeId: string, panOrigin: Viewport): Session {
  return {
    kind,
    pointerId,
    start,
    active: false,
    nodeId,
    panOrigin,
    hostRect: null,
    targets: new Map(),
    anchor: null,
    hit: null,
    wire: null,
    slideDx: 0,
    pinchDist: 0,
    additive: false,
    picked: [],
    timer: null,
  }
}

export function startNodeMode(
  sess: Session,
  pt: Point,
  cur: DragIn,
  onSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  sess.active = true
  sess.hostRect = cur.canvasRef.current?.getBoundingClientRect() ?? null
  const world = cur.worldRef.current
  const el = findDomNode(world, sess.nodeId)
  const node = cur.nodes.find((item) => item.id === sess.nodeId)
  if (!el || !node) {
    return
  }
  const outline = cur.view === SHEET_VIEW.OUTLINE
  sess.targets = readNodeRects(world)
  sess.anchor = hit.makeGhostAnchor(el.getBoundingClientRect(), sess.start, outline)
  const ghost = hit.placeGhost(node, pt, sess.anchor, outline)
  onSnap((prev): DragSnap => ({ ...prev, dragId: sess.nodeId, ghost }))
}

export function stepSession(
  sess: Session,
  ev: PointerEvent,
  touches: ReadonlyMap<number, Point>,
  cur: DragIn,
  onSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  if (sess.kind === MODE_KIND.PINCH) {
    _stepPinch(sess, touches, cur)
    return
  }
  if (sess.pointerId !== ev.pointerId) {
    return
  }
  const pt: Point = { x: ev.clientX, y: ev.clientY }
  const delta: Point = { x: pt.x - sess.start.x, y: pt.y - sess.start.y }
  if (!sess.active && !_tryActivate(sess, pt, delta, cur, onSnap)) {
    return
  }
  ev.preventDefault()
  _applyDelta(sess, pt, delta, cur, onSnap)
}

export function commitSession(sess: Session, cur: DragIn): void {
  if (sess.kind === MODE_KIND.PAN || sess.kind === MODE_KIND.PINCH) {
    cur.canvasRef.current?.classList.remove(CLS_PAN)
    cur.commitVp()
    return
  }
  if (sess.kind === MODE_KIND.MARQUEE) {
    cur.scene.setMarquee(null)
    cur.onMarquee(sess.picked, sess.additive)
    return
  }
  _commitTree(sess, cur)
}

function _commitTree(sess: Session, cur: DragIn): void {
  if (sess.kind === MODE_KIND.NODE && sess.hit) {
    cur.captureFlip()
    cur.onMove(sess.nodeId, sess.hit.slot)
  } else if (sess.kind === MODE_KIND.SLIDE && Math.abs(sess.slideDx) > SLIDE_COMMIT_PX) {
    cur.captureFlip()
    cur.onStep(sess.nodeId, sess.slideDx > 0 ? TREE_ACT.INDENT : TREE_ACT.OUTDENT)
  } else if (sess.kind === MODE_KIND.WIRE) {
    cur.scene.setWire(null)
    if (sess.wire?.toId) {
      cur.onWire(sess.nodeId, sess.wire.toId)
    }
  }
}

function _tryActivate(sess: Session, pt: Point, delta: Point, cur: DragIn, onSnap: (fn: (prev: DragSnap) => DragSnap) => void): boolean {
  if (Math.hypot(delta.x, delta.y) < MIN_MOVE_PX) {
    return false
  }
  if (sess.timer) {
    clearTimeout(sess.timer)
    sess.timer = null
  }
  if (sess.kind === MODE_KIND.SLIDE && Math.abs(delta.y) > Math.abs(delta.x)) {
    sess.pointerId = -1
    return false
  }
  sess.active = true
  if (sess.kind === MODE_KIND.NODE) {
    startNodeMode(sess, pt, cur, onSnap)
  } else if (sess.kind === MODE_KIND.PAN) {
    cur.canvasRef.current?.classList.add(CLS_PAN)
  }
  return true
}

function _applyDelta(
  sess: Session,
  pt: Point,
  delta: Point,
  cur: DragIn,
  onSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  if (sess.kind === MODE_KIND.NODE) {
    _stepNode(sess, pt, cur, onSnap)
  } else if (sess.kind === MODE_KIND.SLIDE) {
    sess.slideDx = clampNum(delta.x, -SLIDE_MAX_PX, SLIDE_MAX_PX)
    onSnap((prev) => ({ ...prev, slide: { id: sess.nodeId, dx: sess.slideDx } }))
  } else if (sess.kind === MODE_KIND.PAN) {
    cur.liveVp({ x: sess.panOrigin.x + delta.x, y: sess.panOrigin.y + delta.y, scale: sess.panOrigin.scale })
  } else if (sess.kind === MODE_KIND.WIRE) {
    _stepWire(sess, pt, cur)
  } else if (sess.kind === MODE_KIND.MARQUEE) {
    _stepMarquee(sess, pt, cur)
  }
}

function _stepNode(
  sess: Session,
  pt: Point,
  cur: DragIn,
  onSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  const node = cur.nodes.find((item) => item.id === sess.nodeId)
  const outline = cur.view === SHEET_VIEW.OUTLINE
  const ghost = node && sess.anchor ? hit.placeGhost(node, pt, sess.anchor, outline) : null
  const canvasRect = sess.hostRect ?? cur.canvasRef.current?.getBoundingClientRect() ?? null
  sess.hostRect = canvasRect
  const found = hit.evalDropHit(cur.nodes, sess.nodeId, pt, canvasRect, sess.targets)
  sess.hit = found
  const nestId = found?.zone === DROP_ZONE.INSIDE ? found.targetId : null
  onSnap((prev): DragSnap => ({
    ...prev,
    ghost: ghost ?? prev.ghost,
    nestId,
    insertBar: found?.insertBar ?? null,
    shifts: found?.shifts ?? EMPTY_SHIFTS,
  }))
}

function _stepWire(sess: Session, pt: Point, cur: DragIn): void {
  const rect = sess.hostRect ?? cur.canvasRef.current?.getBoundingClientRect() ?? null
  if (!rect) {
    return
  }
  sess.hostRect = rect
  const box: NodeBox = { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
  const line = buildRelWire(sess.nodeId, screenToWorld(pt, box, cur.getVp()), cur.layout.spots)
  sess.wire = line
  cur.scene.setWire(line)
}

function _stepMarquee(sess: Session, pt: Point, cur: DragIn): void {
  const rect = sess.hostRect ?? cur.canvasRef.current?.getBoundingClientRect() ?? null
  if (!rect) {
    return
  }
  sess.hostRect = rect
  const box = hit.makeMarquee(sess.start, pt, rect)
  sess.picked = hit.hitMarqueeIds(sess.start, pt, sess.targets)
  cur.scene.setMarquee(box)
}

function _stepPinch(sess: Session, touches: ReadonlyMap<number, Point>, cur: DragIn): void {
  const [first, second] = [...touches.values()]
  const rect = sess.hostRect ?? cur.canvasRef.current?.getBoundingClientRect() ?? null
  if (!first || !second || !rect || sess.pinchDist <= 0) {
    return
  }
  sess.hostRect = rect
  const dist = Math.hypot(first.x - second.x, first.y - second.y)
  const midX = (first.x + second.x) * HALF - rect.left
  const midY = (first.y + second.y) * HALF - rect.top
  cur.liveVp(zoomAround(cur.getVp(), dist / sess.pinchDist, { x: midX, y: midY }))
  sess.pinchDist = dist
}
