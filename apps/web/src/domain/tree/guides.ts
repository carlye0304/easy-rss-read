import type { NodeBox, Point } from '@/domain/board'

export const GUIDE_AXIS = Object.freeze({ X: 'x', Y: 'y' } as const)
export type GuideAxis = (typeof GUIDE_AXIS)[keyof typeof GUIDE_AXIS]

export const GUIDE_KIND = Object.freeze({ CENTER: 'center', EDGE: 'edge' } as const)
export type GuideKind = (typeof GUIDE_KIND)[keyof typeof GUIDE_KIND]

export const RESIZE_DIR = Object.freeze({ NW: 'nw', NE: 'ne', SW: 'sw', SE: 'se' } as const)
export type ResizeDir = (typeof RESIZE_DIR)[keyof typeof RESIZE_DIR]

export interface GuideLine {
  readonly axis: GuideAxis
  readonly kind: GuideKind
  readonly pos: number
  readonly from: number
  readonly to: number
}

export interface SnapOut {
  readonly box: NodeBox
  readonly guides: readonly GuideLine[]
}

interface AxisBest {
  readonly delta: number
  readonly pos: number
  readonly kind: GuideKind
  readonly score: number
  readonly spanFrom: number
  readonly spanTo: number
}

interface AnchorPair {
  readonly src: number
  readonly dst: number
  readonly kind: GuideKind
}

const SCREEN_TOL_PX = 6
const TOL_MIN = 4
const TOL_MAX = 10
const CENTER_BIAS = 0.5
const SPAN_PAD = 8
const HALF = 0.5
const MIN_W = 84
const MIN_H = 44
const ZERO_EPS = 0.6
const PERP_WEIGHT = 1e-5

// 参照 draw.io mxGuide：按缩放比例自适应吸附阈值，独立算 X/Y 轴，
// 多方块命中时按「最小误差 -> 居中优先 -> 最近邻」决定怎么处理，并合并共线标线
export function snapMove(moving: NodeBox, others: readonly NodeBox[], scale: number, bypass = false): SnapOut {
  if (bypass || others.length === 0) {
    return { box: moving, guides: [] }
  }
  const tol = _tolerance(scale)
  const bx = _bestMoveAxis(moving, others, GUIDE_AXIS.X, tol)
  const by = _bestMoveAxis(moving, others, GUIDE_AXIS.Y, tol)
  const next: NodeBox = {
    x: bx ? Math.round(moving.x + bx.delta) : moving.x,
    y: by ? Math.round(moving.y + by.delta) : moving.y,
    w: moving.w,
    h: moving.h,
  }
  return { box: next, guides: _buildGuides(next, bx, by) }
}

export function snapResize(
  box: NodeBox,
  dir: ResizeDir,
  others: readonly NodeBox[],
  scale: number,
  bypass = false,
): SnapOut {
  const clamped = _clampSize(box)
  if (bypass || others.length === 0) {
    return { box: clamped, guides: [] }
  }
  const tol = _tolerance(scale)
  const bx = _bestResizeAxis(clamped, dir, others, GUIDE_AXIS.X, tol)
  const by = _bestResizeAxis(clamped, dir, others, GUIDE_AXIS.Y, tol)
  const next = _applyResize(clamped, dir, bx, by)
  return { box: next, guides: _buildGuides(next, bx, by) }
}

// 拖拽绘形专用吸附：起始点 start 绝对锁死不动，只吸附跟随鼠标的活动角 cur
export function snapCorner(
  start: Point,
  cur: Point,
  others: readonly NodeBox[],
  scale: number,
  bypass = false,
): SnapOut {
  const raw = _spanBox(start, cur)
  if (bypass || others.length === 0) {
    return { box: raw, guides: [] }
  }
  const tol = _tolerance(scale)
  const bx = _bestCorner(raw, cur.x, others, GUIDE_AXIS.X, tol)
  const by = _bestCorner(raw, cur.y, others, GUIDE_AXIS.Y, tol)
  const endPt: Point = {
    x: bx ? Math.round(cur.x + bx.delta) : cur.x,
    y: by ? Math.round(cur.y + by.delta) : cur.y,
  }
  const next = _spanBox(start, endPt)
  return { box: next, guides: _buildGuides(next, bx, by) }
}

function _tolerance(scale: number): number {
  const safe = scale > 0 ? scale : 1
  return Math.max(TOL_MIN, Math.min(TOL_MAX, SCREEN_TOL_PX / safe))
}

function _bestMoveAxis(moving: NodeBox, others: readonly NodeBox[], axis: GuideAxis, tol: number): AxisBest | null {
  let best: AxisBest | null = null
  for (const target of others) {
    best = _pickBetter(best, _evalPairs(moving, target, axis, tol))
  }
  return best ? _mergeColinear(best, moving, others, axis) : null
}

function _bestResizeAxis(
  box: NodeBox,
  dir: ResizeDir,
  others: readonly NodeBox[],
  axis: GuideAxis,
  tol: number,
): AxisBest | null {
  const src = _resizeEdge(box, dir, axis)
  let best: AxisBest | null = null
  for (const target of others) {
    const pairs = _marks(target, axis).map((m): AnchorPair => ({ src, dst: m.val, kind: GUIDE_KIND.EDGE }))
    best = _pickBetter(best, _evalRaw(box, target, pairs, axis, tol))
  }
  return best ? _mergeColinear(best, box, others, axis) : null
}

function _resizeEdge(box: NodeBox, dir: ResizeDir, axis: GuideAxis): number {
  if (axis === GUIDE_AXIS.X) {
    return dir === RESIZE_DIR.NW || dir === RESIZE_DIR.SW ? box.x : box.x + box.w
  }
  return dir === RESIZE_DIR.NW || dir === RESIZE_DIR.NE ? box.y : box.y + box.h
}

function _evalPairs(moving: NodeBox, target: NodeBox, axis: GuideAxis, tol: number): AxisBest | null {
  const mMarks = _marks(moving, axis)
  const tMarks = _marks(target, axis)
  const pairs: AnchorPair[] = []
  for (const m of mMarks) {
    for (const t of tMarks) {
      if (m.kind === t.kind) {
        pairs.push({ src: m.val, dst: t.val, kind: m.kind })
      }
    }
  }
  return _evalRaw(moving, target, pairs, axis, tol)
}

function _evalRaw(
  moving: NodeBox,
  target: NodeBox,
  pairs: readonly AnchorPair[],
  axis: GuideAxis,
  tol: number,
): AxisBest | null {
  let best: AxisBest | null = null
  const perp = _perpDist(moving, target, axis)
  const span = _perpSpan(target, axis)
  for (const pair of pairs) {
    const delta = pair.dst - pair.src
    const err = Math.abs(delta)
    if (err > tol) {
      continue
    }
    const bias = pair.kind === GUIDE_KIND.CENTER ? -CENTER_BIAS : 0
    const item: AxisBest = {
      delta,
      pos: Math.round(pair.dst),
      kind: pair.kind,
      score: err + bias + perp * PERP_WEIGHT,
      spanFrom: span.from,
      spanTo: span.to,
    }
    best = _pickBetter(best, item)
  }
  return best
}

function _mergeColinear(best: AxisBest, moving: NodeBox, others: readonly NodeBox[], axis: GuideAxis): AxisBest {
  const mSpan = _perpSpan(moving, axis)
  let from = Math.min(best.spanFrom, mSpan.from)
  let to = Math.max(best.spanTo, mSpan.to)
  for (const target of others) {
    if (!_marks(target, axis).some((m) => Math.abs(m.val - best.pos) <= ZERO_EPS)) {
      continue
    }
    const span = _perpSpan(target, axis)
    from = Math.min(from, span.from)
    to = Math.max(to, span.to)
  }
  return { ...best, spanFrom: Math.round(from - SPAN_PAD), spanTo: Math.round(to + SPAN_PAD) }
}

function _applyResize(box: NodeBox, dir: ResizeDir, bx: AxisBest | null, by: AxisBest | null): NodeBox {
  const horiz = _applySpan(box.x, box.w, dir === RESIZE_DIR.NW || dir === RESIZE_DIR.SW, bx, MIN_W)
  const vert = _applySpan(box.y, box.h, dir === RESIZE_DIR.NW || dir === RESIZE_DIR.NE, by, MIN_H)
  return { x: horiz.pos, y: vert.pos, w: horiz.size, h: vert.size }
}

function _applySpan(
  pos: number,
  size: number,
  fromStart: boolean,
  hit: AxisBest | null,
  minSize: number,
): { readonly pos: number; readonly size: number } {
  if (!hit) {
    return { pos, size }
  }
  if (!fromStart) {
    return { pos, size: Math.max(minSize, Math.round(size + hit.delta)) }
  }
  const nextSize = size - hit.delta
  return nextSize >= minSize ? { pos: Math.round(pos + hit.delta), size: Math.round(nextSize) } : { pos, size }
}

function _buildGuides(next: NodeBox, bx: AxisBest | null, by: AxisBest | null): GuideLine[] {
  const out: GuideLine[] = []
  if (bx) {
    const span = _perpSpan(next, GUIDE_AXIS.X)
    out.push({
      axis: GUIDE_AXIS.X,
      kind: bx.kind,
      pos: bx.pos,
      from: Math.min(bx.spanFrom, Math.round(span.from - SPAN_PAD)),
      to: Math.max(bx.spanTo, Math.round(span.to + SPAN_PAD)),
    })
  }
  if (by) {
    const span = _perpSpan(next, GUIDE_AXIS.Y)
    out.push({
      axis: GUIDE_AXIS.Y,
      kind: by.kind,
      pos: by.pos,
      from: Math.min(by.spanFrom, Math.round(span.from - SPAN_PAD)),
      to: Math.max(by.spanTo, Math.round(span.to + SPAN_PAD)),
    })
  }
  return out
}

function _marks(box: NodeBox, axis: GuideAxis): { readonly val: number; readonly kind: GuideKind }[] {
  const start = axis === GUIDE_AXIS.X ? box.x : box.y
  const len = axis === GUIDE_AXIS.X ? box.w : box.h
  return [
    { val: start, kind: GUIDE_KIND.EDGE },
    { val: start + len * HALF, kind: GUIDE_KIND.CENTER },
    { val: start + len, kind: GUIDE_KIND.EDGE },
  ]
}

function _perpDist(a: NodeBox, b: NodeBox, axis: GuideAxis): number {
  return axis === GUIDE_AXIS.X ? Math.abs(a.y + a.h * HALF - (b.y + b.h * HALF)) : Math.abs(a.x + a.w * HALF - (b.x + b.w * HALF))
}

function _perpSpan(box: NodeBox, axis: GuideAxis): { readonly from: number; readonly to: number } {
  return axis === GUIDE_AXIS.X ? { from: box.y, to: box.y + box.h } : { from: box.x, to: box.x + box.w }
}

function _clampSize(box: NodeBox): NodeBox {
  return { x: box.x, y: box.y, w: Math.max(MIN_W, box.w), h: Math.max(MIN_H, box.h) }
}

function _bestCorner(
  box: NodeBox,
  src: number,
  others: readonly NodeBox[],
  axis: GuideAxis,
  tol: number,
): AxisBest | null {
  let best: AxisBest | null = null
  for (const target of others) {
    const pairs = _marks(target, axis).map((m): AnchorPair => ({ src, dst: m.val, kind: GUIDE_KIND.EDGE }))
    best = _pickBetter(best, _evalRaw(box, target, pairs, axis, tol))
  }
  return best ? _mergeColinear(best, box, others, axis) : null
}

function _spanBox(a: Point, b: Point): NodeBox {
  const x = Math.round(Math.min(a.x, b.x))
  const y = Math.round(Math.min(a.y, b.y))
  return { x, y, w: Math.max(1, Math.round(Math.abs(b.x - a.x))), h: Math.max(1, Math.round(Math.abs(b.y - a.y))) }
}

function _pickBetter(cur: AxisBest | null, next: AxisBest | null): AxisBest | null {
  return !next || (cur && cur.score <= next.score) ? cur : next
}
