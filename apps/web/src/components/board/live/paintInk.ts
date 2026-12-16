import { INK_TOOL } from '@easy-rss/shared'
import type { InkTool, StrokePt } from '@easy-rss/shared'
import { markerPath, strokeOutline } from '@/domain/ink'

export interface PaintCtx {
  readonly ctx: CanvasRenderingContext2D
  readonly dpr: number
}

export interface SegStyle {
  readonly tool: InkTool
  readonly color: string
  readonly width: number
}

const MIN_PEN_W = 1
const PT_P = 2
const HALF = 0.5
const TWO_PI = Math.PI * 2
const FLAG_ON = '1'
const CAP_ROUND = 'round'
const JOIN_ROUND = 'round'
const CTX_2D = '2d'
const ATTR_MARKER = 'marker'

const penCache = new WeakMap<readonly StrokePt[], string>()
const markCache = new WeakMap<readonly StrokePt[], string>()

export function cachedOutline(points: readonly StrokePt[], width: number): string {
  const hit = penCache.get(points)
  if (hit !== undefined) {
    return hit
  }
  const built = strokeOutline(points, width)
  penCache.set(points, built)
  return built
}

export function cachedMarker(points: readonly StrokePt[]): string {
  const hit = markCache.get(points)
  if (hit !== undefined) {
    return hit
  }
  const built = markerPath(points)
  markCache.set(points, built)
  return built
}

// 同步视口大小与设备 DPR 到实时手绘 Canvas（仅在落笔开始调用一次）
export function prepCanvas(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  isMarker: boolean,
): PaintCtx | null {
  const dpr = Math.max(1, window.devicePixelRatio || 1)
  const w = Math.max(1, Math.round(host.clientWidth))
  const h = Math.max(1, Math.round(host.clientHeight))
  const pw = Math.round(w * dpr)
  const ph = Math.round(h * dpr)
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw
    canvas.height = ph
  }
  if (isMarker) {
    canvas.dataset[ATTR_MARKER] = FLAG_ON
  } else {
    delete canvas.dataset[ATTR_MARKER]
  }
  const ctx = canvas.getContext(CTX_2D)
  if (!ctx) {
    return null
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.lineCap = CAP_ROUND
  ctx.lineJoin = JOIN_ROUND
  return { ctx, dpr }
}

// 增量绘制单段压感笔迹（O(1) 复杂度，不重绘历史线段）
export function paintSeg(
  ctx: CanvasRenderingContext2D,
  prev: StrokePt | null,
  cur: StrokePt,
  style: SegStyle,
): void {
  const width = style.tool === INK_TOOL.MARKER
    ? style.width
    : Math.max(MIN_PEN_W, style.width * cur[PT_P])
  ctx.strokeStyle = style.color
  ctx.fillStyle = style.color
  if (!prev) {
    ctx.beginPath()
    ctx.arc(cur[0], cur[1], width * HALF, 0, TWO_PI)
    ctx.fill()
    return
  }
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(prev[0], prev[1])
  ctx.lineTo(cur[0], cur[1])
  ctx.stroke()
}

export function clearCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) {
    return
  }
  const ctx = canvas.getContext(CTX_2D)
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
  delete canvas.dataset[ATTR_MARKER]
}
