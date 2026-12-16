import { INK_TOOL } from '@easy-rss/shared'
import type { InkStroke, StrokePt } from '@easy-rss/shared'
import { cachedMarker, cachedOutline } from '@/components/board/live/paintInk'
import type { Point } from '@/domain/board'
import type { RelLine } from '@/domain/tree/viewport'

export interface WorldRect {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

const MARKER_ALPHA = 0.34
const HIT_DIST = 12
const CAP_ROUND = 'round'
const JOIN_ROUND = 'round'
const D_CACHE_MAX = 600
const CURVE_STEPS = 16
const CUBIC_LEN = 8
const CUBIC_K = 3
const CMD_M = 'M'
const CMD_C = 'C'
const COMMA = ','
const SPACE = ' '
const IDX_Y0 = 1
const IDX_X1 = 2
const IDX_Y1 = 3
const IDX_X2 = 4
const IDX_Y2 = 5
const IDX_X3 = 6
const IDX_Y3 = 7

const pathCache = new WeakMap<readonly StrokePt[], Path2D>()
const boxCache = new WeakMap<readonly StrokePt[], WorldRect>()
const dCache = new Map<string, Path2D>()
const curveCache = new Map<string, readonly Point[]>()

export function drawInkStrokes(
  ctx: CanvasRenderingContext2D,
  strokes: readonly InkStroke[],
  hidden: ReadonlySet<string>,
  view: WorldRect,
): void {
  for (const stroke of strokes) {
    if (hidden.has(stroke.id) || !_boxHit(_strokeBox(stroke.points), view)) {
      continue
    }
    const p2d = _strokePath(stroke)
    if (stroke.tool === INK_TOOL.MARKER) {
      ctx.save()
      ctx.globalAlpha = MARKER_ALPHA
      ctx.strokeStyle = stroke.color
      ctx.lineWidth = stroke.width
      ctx.lineCap = CAP_ROUND
      ctx.lineJoin = JOIN_ROUND
      ctx.setLineDash([])
      ctx.stroke(p2d)
      ctx.restore()
    } else {
      ctx.fillStyle = stroke.color
      ctx.fill(p2d)
    }
  }
}

export function pathFromD(d: string): Path2D {
  const hit = dCache.get(d)
  if (hit) {
    return hit
  }
  if (dCache.size >= D_CACHE_MAX) {
    dCache.clear()
  }
  const built = new Path2D(d)
  dCache.set(d, built)
  return built
}

// 基于真实三次贝塞尔弧段采样计算最近距离，避免大弧度 S 线或回环曲线中段点击脱靶
export function hitRelEdge(
  worldPt: Point,
  rels: readonly RelLine[],
  maxDist = HIT_DIST,
): RelLine | null {
  let best: RelLine | null = null
  let bestDist = maxDist
  for (const rel of rels) {
    const dist = _polyDist(worldPt, _curvePts(rel))
    if (dist <= bestDist) {
      bestDist = dist
      best = rel
    }
  }
  return best
}

function _curvePts(rel: RelLine): readonly Point[] {
  const cached = curveCache.get(rel.d)
  if (cached) {
    return cached
  }
  if (curveCache.size >= D_CACHE_MAX) {
    curveCache.clear()
  }
  const nums = rel.d
    .replaceAll(CMD_M, SPACE)
    .replaceAll(CMD_C, SPACE)
    .replaceAll(COMMA, SPACE)
    .trim()
    .split(SPACE)
    .filter(Boolean)
    .map(Number)
  const pts = nums.length === CUBIC_LEN && nums.every(Number.isFinite)
    ? _sampleCubic(nums)
    : [rel.start, rel.mid, rel.end]
  curveCache.set(rel.d, pts)
  return pts
}

function _sampleCubic(n: readonly number[]): readonly Point[] {
  const p0 = { x: n[0] ?? 0, y: n[IDX_Y0] ?? 0 }
  const p1 = { x: n[IDX_X1] ?? 0, y: n[IDX_Y1] ?? 0 }
  const p2 = { x: n[IDX_X2] ?? 0, y: n[IDX_Y2] ?? 0 }
  const p3 = { x: n[IDX_X3] ?? 0, y: n[IDX_Y3] ?? 0 }
  const pts: Point[] = []
  for (let i = 0; i <= CURVE_STEPS; i += 1) {
    const t = i / CURVE_STEPS
    const u = 1 - t
    const w0 = u * u * u
    const w1 = CUBIC_K * u * u * t
    const w2 = CUBIC_K * u * t * t
    const w3 = t * t * t
    pts.push({
      x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
      y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y,
    })
  }
  return pts
}

function _polyDist(pt: Point, poly: readonly Point[]): number {
  let best = Infinity
  for (let i = 1; i < poly.length; i += 1) {
    const prev = poly[i - 1]
    const cur = poly[i]
    if (prev && cur) {
      best = Math.min(best, _segDist(pt, prev, cur))
    }
  }
  return best
}

function _strokePath(stroke: InkStroke): Path2D {
  const hit = pathCache.get(stroke.points)
  if (hit) {
    return hit
  }
  const d = stroke.tool === INK_TOOL.MARKER
    ? cachedMarker(stroke.points)
    : cachedOutline(stroke.points, stroke.width)
  const built = new Path2D(d)
  pathCache.set(stroke.points, built)
  return built
}

function _strokeBox(pts: readonly StrokePt[]): WorldRect {
  const hit = boxCache.get(pts)
  if (hit) {
    return hit
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const pt of pts) {
    minX = Math.min(minX, pt[0])
    minY = Math.min(minY, pt[1])
    maxX = Math.max(maxX, pt[0])
    maxY = Math.max(maxY, pt[1])
  }
  const built: WorldRect = { minX, minY, maxX, maxY }
  boxCache.set(pts, built)
  return built
}

function _boxHit(a: WorldRect, b: WorldRect): boolean {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY
}

function _segDist(pt: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq <= 0) {
    return Math.hypot(pt.x - a.x, pt.y - a.y)
  }
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq))
  return Math.hypot(pt.x - (a.x + dx * t), pt.y - (a.y + dy * t))
}
