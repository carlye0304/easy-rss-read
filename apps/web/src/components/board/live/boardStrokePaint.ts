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

const pathCache = new WeakMap<readonly StrokePt[], Path2D>()
const boxCache = new WeakMap<readonly StrokePt[], WorldRect>()
const dCache = new Map<string, Path2D>()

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

export function hitRelEdge(worldPt: Point, rels: readonly RelLine[]): RelLine | null {
  for (const rel of rels) {
    if (_segDist(worldPt, rel.start, rel.mid) <= HIT_DIST || _segDist(worldPt, rel.mid, rel.end) <= HIT_DIST) {
      return rel
    }
  }
  return null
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
