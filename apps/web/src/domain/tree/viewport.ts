import type { NodeBox, Point, Size } from '@/domain/board'
import type { NodeSpot } from '@/domain/tree/layout'

export {
  buildRelEdges,
  buildRelWire,
  expandBounds,
  relEnds,
} from '@/domain/tree/relRoute'
export type { RelLine, WireLine } from '@/domain/tree/relRoute'

export interface Viewport {
  readonly x: number
  readonly y: number
  readonly scale: number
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
