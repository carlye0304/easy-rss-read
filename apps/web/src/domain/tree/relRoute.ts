import { EDGE_KIND } from '@easy-rss/shared'
import type { MapEdge } from '@easy-rss/shared'
import type { NodeBox, Point } from '@/domain/board'
import type { MapBounds, NodeSpot } from '@/domain/tree/layout'

export interface RelLine {
  readonly id: string
  readonly fromId: string
  readonly toId: string
  readonly d: string
  readonly start: Point
  readonly end: Point
  readonly mid: Point
  readonly endAng: number
  readonly label: string
}

export interface RelEnds {
  readonly start: Point
  readonly end: Point
  readonly mid: Point
  readonly endAng: number
  readonly d: string
}

export interface WireLine {
  readonly fromId: string
  readonly toId: string | null
  readonly d: string
  readonly start: Point
  readonly end: Point
  readonly endAng: number
  readonly snapBox: NodeBox | null
}

const HALF = 0.5
const HALF_PI = Math.PI * 0.5
const QUARTER = 0.25
const MIN_CURVE = 42
const SIDE_BOW = 46
const SIDE_MARGIN = 12
const REL_LBL_PAD = 36
const ALIGN_SNAP = 40
const ARROW_GAP = 4
const HIT_PAD = 10

export function buildRelEdges(edges: readonly MapEdge[], spots: ReadonlyMap<string, NodeSpot>): readonly RelLine[] {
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
  return { x: minX, y: minY, w: Math.max(maxX - minX, 1), h: Math.max(maxY - minY, 1) }
}

export function buildRelWire(fromId: string, cursor: Point, spots: ReadonlyMap<string, NodeSpot>): WireLine | null {
  const from = spots.get(fromId)
  if (!from) {
    return null
  }
  const toId = _hitSpot(cursor, fromId, spots)
  const target = toId ? spots.get(toId) : undefined
  if (!target) {
    return _freeWire(fromId, from, cursor)
  }
  const ends = relEnds(from, target, spots)
  return {
    fromId,
    toId,
    d: ends.d,
    start: ends.start,
    end: ends.end,
    endAng: ends.endAng,
    snapBox: { x: target.x, y: target.y, w: target.w, h: target.h },
  }
}

// 按卡片相对方位选最短清晰路径：上下堆叠直连底→顶，回环边自动避开被占一侧，左右并排连右→左
export function relEnds(from: NodeSpot, to: NodeSpot, spots: ReadonlyMap<string, NodeSpot>): RelEnds {
  const cx1 = from.x + from.w * HALF
  const cx2 = to.x + to.w * HALF
  const y1 = from.y + from.h * HALF
  const y2 = to.y + to.h * HALF
  if (to.x >= from.x + from.w) {
    return _mkEnd({ x: from.x + from.w, y: y1 }, { x: to.x - ARROW_GAP, y: y2 }, 0, false)
  }
  if (from.x >= to.x + to.w) {
    return _mkEnd({ x: from.x, y: y1 }, { x: to.x + to.w + ARROW_GAP, y: y2 }, Math.PI, false)
  }
  if (to.y < from.y + from.h) {
    return _loopEnds(from, to, spots)
  }
  const x2 = Math.abs(cx1 - cx2) <= ALIGN_SNAP ? cx1 : cx2
  return _mkEnd({ x: cx1, y: from.y + from.h }, { x: x2, y: to.y - ARROW_GAP }, HALF_PI, true)
}

function _freeWire(fromId: string, from: NodeSpot, cursor: Point): WireLine {
  const cx = from.x + from.w * HALF
  const cy = from.y + from.h * HALF
  const outR = cursor.x - (from.x + from.w)
  const outL = from.x - cursor.x
  const outB = cursor.y - (from.y + from.h)
  const outT = from.y - cursor.y
  const best = Math.max(outR, outL, outB, outT)
  if (best <= 0 || outR === best) {
    const start: Point = { x: from.x + from.w, y: cy }
    return _mkWire(fromId, start, cursor, 0, false)
  }
  if (outL === best) {
    const start: Point = { x: from.x, y: cy }
    return _mkWire(fromId, start, cursor, Math.PI, false)
  }
  const down = outB === best
  const start: Point = { x: cx, y: down ? from.y + from.h : from.y }
  return _mkWire(fromId, start, cursor, down ? HALF_PI : -HALF_PI, true)
}

function _mkWire(fromId: string, start: Point, end: Point, endAng: number, vert: boolean): WireLine {
  return {
    fromId,
    toId: null,
    d: vert ? _vertCurve(start, end) : _curvePath(start, end),
    start,
    end,
    endAng,
    snapBox: null,
  }
}

function _mkEnd(start: Point, end: Point, endAng: number, vert: boolean): RelEnds {
  return {
    start,
    end,
    mid: _midPt(start, end),
    endAng,
    d: vert ? _vertCurve(start, end) : _curvePath(start, end),
  }
}

function _formatRel(edge: MapEdge, spots: ReadonlyMap<string, NodeSpot>): RelLine | null {
  const from = spots.get(edge.from)
  const to = spots.get(edge.to)
  if (!from || !to) {
    return null
  }
  const ends = relEnds(from, to, spots)
  return {
    id: edge.id,
    fromId: edge.from,
    toId: edge.to,
    ...ends,
    label: edge.label,
  }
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
    endAng: left ? 0 : Math.PI,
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
  const sign = end.y >= start.y ? 1 : -1
  return _cubicSvg(start, { x: start.x, y: start.y + sign * dy }, { x: end.x, y: end.y - sign * dy }, end)
}

function _curvePath(start: Point, end: Point): string {
  const span = Math.max(MIN_CURVE, Math.round(Math.abs(end.x - start.x) * HALF))
  const sign = end.x >= start.x ? 1 : -1
  return _cubicSvg(start, { x: start.x + sign * span, y: start.y }, { x: end.x - sign * span, y: end.y }, end)
}

function _cubicSvg(start: Point, c1: Point, c2: Point, end: Point): string {
  return `M ${String(start.x)} ${String(start.y)} C ${String(c1.x)} ${String(c1.y)}, ${String(c2.x)} ${String(c2.y)}, ${String(end.x)} ${String(end.y)}`
}

function _hitSpot(cursor: Point, skipId: string, spots: ReadonlyMap<string, NodeSpot>): string | null {
  let hit: string | null = null
  for (const spot of spots.values()) {
    if (spot.id !== skipId && _inBox(cursor, spot)) {
      hit = spot.id
    }
  }
  return hit
}

function _inBox(pt: Point, box: NodeBox): boolean {
  const hitX = pt.x >= box.x - HIT_PAD && pt.x <= box.x + box.w + HIT_PAD
  const hitY = pt.y >= box.y - HIT_PAD && pt.y <= box.y + box.h + HIT_PAD
  return hitX && hitY
}
