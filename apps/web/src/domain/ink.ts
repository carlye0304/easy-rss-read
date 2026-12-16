import type { StrokePt } from '@easy-rss/shared'
import type { Point } from '@/domain/board'

export const DRAW_MODE = Object.freeze({
  SELECT: 'select',
  PEN: 'pen',
  MARKER: 'marker',
  ERASER: 'eraser',
} as const)

export type DrawMode = (typeof DRAW_MODE)[keyof typeof DRAW_MODE]

export const INK_COLORS: readonly string[] = Object.freeze([
  '#231F1B',
  '#E6EAF0',
  '#E05A3F',
  '#3B82F6',
])

export const PEN_WIDTHS: readonly number[] = Object.freeze([1.8, 3.2, 5.6])
export const MARKER_WIDTHS: readonly number[] = Object.freeze([10, 16, 24])
export const ERASER_SIZES: readonly number[] = Object.freeze([10, 22, 40])

export const CORNER_KIND = Object.freeze({
  ROUND: 'round',
  SHARP: 'sharp',
} as const)

export type CornerKind = (typeof CORNER_KIND)[keyof typeof CORNER_KIND]

const PEN_TYPE = 'pen'
const MIN_PRESSURE = 0.2
const MAX_PRESSURE = 1
const DEF_PRESSURE = 0.55
const VEL_SCALE = 0.018
const EMA_KEEP = 0.65
const EMA_NEW = 0.35
const HALF = 0.5
const DOUBLE = 2
const PT_P = 2
const MIN_WIDTH = 0.5
const PREV_TAIL = 2
const EPS = 0.001
const DEC_MUL = 10
const PRES_MUL = 100
const HIT_PAD = 6
const SPACE = ' '
const CLOSE_Z = 'Z'

export interface RawTap {
  readonly x: number
  readonly y: number
  readonly t: number
}

// 真实压感（Apple Pencil / 数位板）直接读取 pressure；鼠标按屏幕像素速度 + EMA 平滑模拟自然笔锋
export function samplePressure(
  pointerType: string,
  pressure: number,
  prev: RawTap | null,
  cur: RawTap,
  prevP = DEF_PRESSURE,
): number {
  if (pointerType === PEN_TYPE && pressure > 0) {
    return _clamp(pressure, MIN_PRESSURE, MAX_PRESSURE)
  }
  if (!prev) {
    return DEF_PRESSURE
  }
  const dt = Math.max(1, cur.t - prev.t)
  const speed = Math.hypot(cur.x - prev.x, cur.y - prev.y) / dt
  const target = _clamp(MAX_PRESSURE - speed * VEL_SCALE, MIN_PRESSURE, MAX_PRESSURE)
  return _clamp(prevP * EMA_KEEP + target * EMA_NEW, MIN_PRESSURE, MAX_PRESSURE)
}

// 把带压感的点列展开为首尾带半圆笔帽的闭合变宽矢量轮廓，与实时 round 笔触无缝一致
export function strokeOutline(points: readonly StrokePt[], baseWidth: number): string {
  const first = points[0]
  if (!first) {
    return ''
  }
  if (points.length === 1) {
    return _dotSvg(first[0], first[1], Math.max(MIN_WIDTH, baseWidth * first[PT_P] * HALF))
  }
  const left: Point[] = []
  const right: Point[] = []
  const radii: number[] = []
  for (let idx = 0; idx < points.length; idx += 1) {
    const cur = points[idx]
    if (!cur) {
      continue
    }
    const r = Math.max(MIN_WIDTH, baseWidth * cur[PT_P] * HALF)
    const vec = _normal(points[Math.max(0, idx - 1)] ?? cur, points[Math.min(points.length - 1, idx + 1)] ?? cur)
    left.push({ x: cur[0] + vec.x * r, y: cur[1] + vec.y * r })
    right.push({ x: cur[0] - vec.x * r, y: cur[1] - vec.y * r })
    radii.push(r)
  }
  return _ribbonSvg(left, right, radii)
}

// 荧光笔走等宽半透明平滑折线，确保压在文字上方依然清晰可读
export function markerPath(points: readonly StrokePt[]): string {
  const first = points[0]
  if (!first) {
    return ''
  }
  if (points.length === 1) {
    return `M ${_r(first[0])} ${_r(first[1])} L ${_r(first[0] + EPS)} ${_r(first[1])}`
  }
  const cmds = [`M ${_r(first[0])} ${_r(first[1])}`]
  for (let idx = 1; idx < points.length - 1; idx += 1) {
    const p = points[idx]
    const n = points[idx + 1]
    if (p && n) {
      cmds.push(`Q ${_r(p[0])} ${_r(p[1])} ${_r((p[0] + n[0]) * HALF)} ${_r((p[1] + n[1]) * HALF)}`)
    }
  }
  const last = points[points.length - 1]
  if (last) {
    cmds.push(`L ${_r(last[0])} ${_r(last[1])}`)
  }
  return cmds.join(SPACE)
}

export function simplifyPts(points: readonly StrokePt[], minDist: number): StrokePt[] {
  const first = points[0]
  if (!first) {
    return []
  }
  const out: StrokePt[] = [[_r(first[0]), _r(first[1]), _rp(first[PT_P])]]
  let prev = first
  for (let idx = 1; idx < points.length; idx += 1) {
    const cur = points[idx]
    if (!cur) {
      continue
    }
    const isLast = idx === points.length - 1
    if (isLast || Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) >= minDist) {
      out.push([_r(cur[0]), _r(cur[1]), _rp(cur[PT_P])])
      prev = cur
    }
  }
  return out
}

export function hitsStroke(
  points: readonly StrokePt[],
  pt: Point,
  width: number,
  pad = HIT_PAD,
): boolean {
  const limit = Math.max(pad, width * HALF + pad)
  for (let idx = 0; idx < points.length; idx += 1) {
    const cur = points[idx]
    if (!cur) {
      continue
    }
    const next = points[idx + 1]
    const dist = next ? _segDist(pt, cur, next) : Math.hypot(pt.x - cur[0], pt.y - cur[1])
    if (dist <= limit) {
      return true
    }
  }
  return false
}

function _normal(a: StrokePt, b: StrokePt): Point {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < EPS) {
    return { x: 0, y: 1 }
  }
  return { x: -dy / len, y: dx / len }
}

function _ribbonSvg(
  left: readonly Point[],
  right: readonly Point[],
  radii: readonly number[],
): string {
  const head = left[0]
  const tailRight = right[right.length - 1]
  if (!head || !tailRight) {
    return ''
  }
  const parts = [`M ${_r(head.x)} ${_r(head.y)}`]
  for (let idx = 1; idx < left.length; idx += 1) {
    const pt = left[idx]
    if (pt) {
      parts.push(`L ${_r(pt.x)} ${_r(pt.y)}`)
    }
  }
  parts.push(_arcCmd(radii[radii.length - 1], tailRight))
  for (let idx = right.length - PREV_TAIL; idx >= 0; idx -= 1) {
    const pt = right[idx]
    if (pt) {
      parts.push(`L ${_r(pt.x)} ${_r(pt.y)}`)
    }
  }
  parts.push(_arcCmd(radii[0], head))
  parts.push(CLOSE_Z)
  return parts.join(SPACE)
}

function _arcCmd(radius: number | undefined, to: Point): string {
  const rr = _r(radius ?? MIN_WIDTH)
  return `A ${rr} ${rr} 0 0 0 ${_r(to.x)} ${_r(to.y)}`
}

function _dotSvg(x: number, y: number, r: number): string {
  const d = _r(r * DOUBLE)
  const rr = _r(r)
  return `M ${_r(x - r)} ${_r(y)} a ${rr} ${rr} 0 1 0 ${d} 0 a ${rr} ${rr} 0 1 0 -${d} 0`
}

function _segDist(p: Point, a: StrokePt, b: StrokePt): number {
  const vx = b[0] - a[0]
  const vy = b[1] - a[1]
  const lenSq = vx * vx + vy * vy
  if (lenSq < EPS) {
    return Math.hypot(p.x - a[0], p.y - a[1])
  }
  const t = _clamp(((p.x - a[0]) * vx + (p.y - a[1]) * vy) / lenSq, 0, 1)
  return Math.hypot(p.x - (a[0] + t * vx), p.y - (a[1] + t * vy))
}

function _clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

function _r(val: number): number {
  return Math.round(val * DEC_MUL) / DEC_MUL
}

function _rp(val: number): number {
  return Math.round(val * PRES_MUL) / PRES_MUL
}
