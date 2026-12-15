import type { NodeBox, Point } from '@/domain/board'

export interface TaperedInk {
  readonly d: string
  readonly ink: string
  readonly maskBox: NodeBox
}

const HANDLE_RATIO = 0.52
const BEZIER_STEPS = 32
const BEZIER_K = 3
const BEZIER_D = 2
const INK_START_W = 1.65
const INK_TAPER_W = 1.05
const MASK_PAD = 4
const MASK_SPAN = 8
const FIXED_DIGITS = 2
const JOIN_L = 'L'

export function taperedInk(start: Point, end: Point): TaperedInk {
  const dx = (end.x - start.x) * HANDLE_RATIO
  const c1: Point = { x: start.x + dx, y: start.y }
  const c2: Point = { x: end.x - dx, y: end.y }
  const d = `M ${String(start.x)} ${String(start.y)} C ${String(c1.x)} ${String(c1.y)}, ${String(c2.x)} ${String(c2.y)}, ${String(end.x)} ${String(end.y)}`
  const left: string[] = []
  const right: string[] = []
  for (let step = 0; step <= BEZIER_STEPS; step += 1) {
    const t = step / BEZIER_STEPS
    const pt = _sampleCubic(start, c1, c2, end, t)
    const tg = _sampleTangent(start, c1, c2, end, t)
    const scale = (INK_START_W - INK_TAPER_W * t) / (Math.hypot(tg.x, tg.y) || 1)
    left.push(_fmtPt(pt.x - tg.y * scale, pt.y + tg.x * scale))
    right.push(_fmtPt(pt.x + tg.y * scale, pt.y - tg.x * scale))
  }
  const ink = `M${[...left, ...right.reverse()].join(JOIN_L)}Z`
  const maskBox: NodeBox = {
    x: Math.min(start.x, end.x) - MASK_PAD,
    y: Math.min(start.y, end.y) - MASK_PAD,
    w: Math.abs(end.x - start.x) + MASK_SPAN,
    h: Math.abs(end.y - start.y) + MASK_SPAN,
  }
  return { d, ink, maskBox }
}

function _sampleCubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t
  const b0 = u * u * u
  const b1 = BEZIER_K * u * u * t
  const b2 = BEZIER_K * u * t * t
  const b3 = t * t * t
  return {
    x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
  }
}

function _sampleTangent(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t
  const a = u * u
  const b = BEZIER_D * u * t
  const c = t * t
  return {
    x: a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
    y: a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y),
  }
}

function _fmtPt(x: number, y: number): string {
  return `${x.toFixed(FIXED_DIGITS)},${y.toFixed(FIXED_DIGITS)}`
}
