import { EDGE_KIND } from '@easy-rss/shared'
import type { MapEdge } from '@easy-rss/shared'
import type { NodeBox, Point, Size } from '@/domain/board'
import type { MapBounds, NodeSpot } from '@/domain/tree/layout'

export interface Viewport {
  readonly x: number
  readonly y: number
  readonly scale: number
}

export interface RelLine {
  readonly id: string
  readonly d: string
  readonly stroke: string
  readonly gradId: string | null
  readonly fromInk: string
  readonly toInk: string
  readonly start: Point
  readonly end: Point
  readonly mid: Point
  readonly label: string
}

export interface WireLine {
  readonly fromId: string
  readonly toId: string | null
  readonly d: string
  readonly end: Point
}

const FIT_TOP_PAD = 72
const FIT_BOTTOM_PAD = 92
const FIT_PAD_X = 48
const DOUBLE = 2
const FIT_MIN = 0.43
const FIT_MAX = 1.13
const ZOOM_MIN = 0.32
const ZOOM_MAX = 2.4
const CENTER_MIN = 1
const CENTER_MAX = 1.25
const CENTER_PAD_Y = 54
const HALF = 0.5
const QUARTER = 0.25
const MIN_CURVE = 42
const SIDE_BOW = 46
const SIDE_MARGIN = 12
const REL_LBL_PAD = 36
const ALIGN_SNAP = 40
const ARROW_GAP = 4
const HIT_PAD = 10
const REL_STROKE = 'color-mix(in srgb, var(--ink-2) 52%, transparent)'
const PERCENT = 100

export const INIT_VIEWPORT: Viewport = Object.freeze({ x: 36, y: 24, scale: 1 })

export function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

export function scaleLabel(scale: number): string {
  return `${String(Math.round(scale * PERCENT))}%`
}

export function fitViewport(
  canvas: Size,
  bounds: Size & { readonly x?: number; readonly y?: number },
): Viewport {
  if (canvas.w <= 0 || canvas.h <= 0) {
    return INIT_VIEWPORT
  }
  const roomH = Math.max(1, canvas.h - FIT_TOP_PAD - FIT_BOTTOM_PAD)
  const safeW = Math.max(bounds.w, 1)
  const safeH = Math.max(bounds.h, 1)
  const rx = (canvas.w - FIT_PAD_X * DOUBLE) / safeW
  const ry = roomH / safeH
  const scale = clampNum(Math.min(rx, ry), FIT_MIN, FIT_MAX)
  const ox = bounds.x ?? 0
  const oy = bounds.y ?? 0
  return {
    x: (canvas.w - safeW * scale) * HALF - ox * scale,
    y: FIT_TOP_PAD + (roomH - safeH * scale) * HALF - oy * scale,
    scale,
  }
}

export function zoomAround(vp: Viewport, factor: number, origin: Point): Viewport {
  const nextScale = clampNum(vp.scale * factor, ZOOM_MIN, ZOOM_MAX)
  const ratio = nextScale / vp.scale
  return {
    x: origin.x - (origin.x - vp.x) * ratio,
    y: origin.y - (origin.y - vp.y) * ratio,
    scale: nextScale,
  }
}

export function centerOnSpot(vp: Viewport, spot: NodeSpot, canvas: Size): Viewport {
  const scale = clampNum(vp.scale, CENTER_MIN, CENTER_MAX)
  const cx = spot.x + spot.w * HALF
  const cy = spot.y + spot.h * HALF
  return {
    x: canvas.w * HALF - cx * scale,
    y: (canvas.h - CENTER_PAD_Y) * HALF - cy * scale,
    scale,
  }
}

export function screenToWorld(client: Point, canvasRect: NodeBox, vp: Viewport): Point {
  return {
    x: (client.x - canvasRect.x - vp.x) / vp.scale,
    y: (client.y - canvasRect.y - vp.y) / vp.scale,
  }
}

export function boxIntersects(left: NodeBox, right: NodeBox): boolean {
  const hitX = left.x < right.x + right.w && left.x + left.w > right.x
  const hitY = left.y < right.y + right.h && left.y + left.h > right.y
  return hitX && hitY
}

export function buildRelEdges(
  edges: readonly MapEdge[],
  spots: ReadonlyMap<string, NodeSpot>,
): readonly RelLine[] {
  return edges.flatMap((edge) => {
    if (edge.kind !== EDGE_KIND.RELATION) {
      return []
    }
    const line = _formatRel(edge, spots)
    return line ? [line] : []
  })
}

export function expandBounds(bounds: MapBounds, rels: readonly RelLine[]): MapBounds {
  if (rels.length === 0) {
    return bounds
  }
  let minX = bounds.x
  let minY = bounds.y
  let maxX = bounds.x + bounds.w
  let maxY = bounds.y + bounds.h
  for (const rel of rels) {
    minX = Math.min(minX, rel.mid.x - REL_LBL_PAD)
    maxX = Math.max(maxX, rel.mid.x + REL_LBL_PAD)
    minY = Math.min(minY, rel.mid.y - SIDE_MARGIN)
    maxY = Math.max(maxY, rel.mid.y + SIDE_MARGIN)
  }
  return {
    x: minX,
    y: minY,
    w: Math.max(maxX - minX, 1),
    h: Math.max(maxY - minY, 1),
  }
}

export function buildRelWire(
  fromId: string,
  cursor: Point,
  spots: ReadonlyMap<string, NodeSpot>,
): WireLine | null {
  const from = spots.get(fromId)
  if (!from) {
    return null
  }
  const start: Point = { x: from.x + from.w, y: from.y + from.h * HALF }
  const toId = _hitSpot(cursor, fromId, spots)
  const target = toId ? spots.get(toId) : undefined
  const end: Point = target ? { x: target.x, y: target.y + target.h * HALF } : cursor
  return { fromId, toId, d: _curvePath(start, end), end }
}

function _formatRel(edge: MapEdge, spots: ReadonlyMap<string, NodeSpot>): RelLine | null {
  const from = spots.get(edge.from)
  const to = spots.get(edge.to)
  if (!from || !to) {
    return null
  }
  const ends = _relEnds(from, to, spots)
  return {
    id: edge.id,
    d: ends.d,
    stroke: REL_STROKE,
    gradId: null,
    fromInk: REL_STROKE,
    toInk: REL_STROKE,
    start: ends.start,
    end: ends.end,
    mid: ends.mid,
    label: edge.label,
  }
}

interface RelEnds {
  readonly start: Point
  readonly end: Point
  readonly mid: Point
  readonly d: string
}

// 按卡片相对方位选最短清晰路径：上下堆叠直连底→顶，回环边自动避开被占一侧，左右并排连右→左
function _relEnds(from: NodeSpot, to: NodeSpot, spots: ReadonlyMap<string, NodeSpot>): RelEnds {
  const cx1 = from.x + from.w * HALF
  const cx2 = to.x + to.w * HALF
  const y1 = from.y + from.h * HALF
  const y2 = to.y + to.h * HALF
  if (to.x >= from.x + from.w) {
    const start = { x: from.x + from.w, y: y1 }
    const end = { x: to.x - ARROW_GAP, y: y2 }
    return { start, end, mid: _midPt(start, end), d: _curvePath(start, end) }
  }
  if (from.x >= to.x + to.w) {
    const start = { x: from.x, y: y1 }
    const end = { x: to.x + to.w + ARROW_GAP, y: y2 }
    return { start, end, mid: _midPt(start, end), d: _curvePath(start, end) }
  }
  if (to.y < from.y + from.h) {
    return _loopEnds(from, to, spots)
  }
  const x1 = cx1
  const x2 = Math.abs(cx1 - cx2) <= ALIGN_SNAP ? cx1 : cx2
  const start = { x: x1, y: from.y + from.h }
  const end = { x: x2, y: to.y - ARROW_GAP }
  return { start, end, mid: _midPt(start, end), d: _vertCurve(start, end) }
}

function _loopEnds(from: NodeSpot, to: NodeSpot, spots: ReadonlyMap<string, NodeSpot>): RelEnds {
  const y1 = from.y + from.h * HALF
  const y2 = to.y + to.h * HALF
  const left = _rightBlocked(from, to, spots)
  const start = { x: left ? from.x : from.x + from.w, y: y1 }
  const end = { x: left ? to.x - ARROW_GAP : to.x + to.w + ARROW_GAP, y: y2 }
  const outer = left ? Math.min(start.x, end.x) - SIDE_BOW : Math.max(start.x, end.x) + SIDE_BOW
  const midX = Math.round(outer + (left ? SIDE_BOW : -SIDE_BOW) * QUARTER)
  return {
    start,
    end,
    mid: { x: midX, y: Math.round((y1 + y2) * HALF) },
    d: _cubicSvg(start, { x: outer, y: y1 }, { x: outer, y: y2 }, end),
  }
}

function _rightBlocked(from: NodeSpot, to: NodeSpot, spots: ReadonlyMap<string, NodeSpot>): boolean {
  const edgeX = Math.max(from.x + from.w, to.x + to.w) - SIDE_MARGIN
  const topY = Math.min(from.y, to.y)
  const botY = Math.max(from.y + from.h, to.y + to.h)
  for (const spot of spots.values()) {
    if (spot.id === from.id || spot.id === to.id) {
      continue
    }
    if (spot.x >= edgeX && spot.y + spot.h >= topY && spot.y <= botY) {
      return true
    }
  }
  return false
}

function _midPt(a: Point, b: Point): Point {
  return { x: Math.round((a.x + b.x) * HALF), y: Math.round((a.y + b.y) * HALF) }
}

function _vertCurve(start: Point, end: Point): string {
  const dy = Math.max(MIN_CURVE, Math.round(Math.abs(end.y - start.y) * HALF))
  return _cubicSvg(start, { x: start.x, y: start.y + dy }, { x: end.x, y: end.y - dy }, end)
}

function _curvePath(start: Point, end: Point): string {
  const span = Math.max(MIN_CURVE, Math.round(Math.abs(end.x - start.x) * HALF))
  const sign = end.x >= start.x ? 1 : -1
  const c1 = { x: start.x + sign * span, y: start.y }
  const c2 = { x: end.x - sign * span, y: end.y }
  return _cubicSvg(start, c1, c2, end)
}

function _cubicSvg(start: Point, c1: Point, c2: Point, end: Point): string {
  return `M ${String(start.x)} ${String(start.y)} C ${String(c1.x)} ${String(c1.y)}, ${String(c2.x)} ${String(c2.y)}, ${String(end.x)} ${String(end.y)}`
}

function _hitSpot(
  cursor: Point,
  skipId: string,
  spots: ReadonlyMap<string, NodeSpot>,
): string | null {
  for (const spot of spots.values()) {
    if (spot.id !== skipId && _inBox(cursor, spot)) {
      return spot.id
    }
  }
  return null
}

function _inBox(pt: Point, box: NodeBox): boolean {
  const hitX = pt.x >= box.x - HIT_PAD && pt.x <= box.x + box.w + HIT_PAD
  const hitY = pt.y >= box.y - HIT_PAD && pt.y <= box.y + box.h + HIT_PAD
  return hitX && hitY
}
