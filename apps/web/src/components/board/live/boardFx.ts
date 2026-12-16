import { NODE_SHAPE } from '@easy-rss/shared'
import type { NodeShape } from '@easy-rss/shared'
import type { NodeBox } from '@/domain/board'
import { GUIDE_AXIS, GUIDE_KIND } from '@/domain/tree/guides'
import type { GuideLine } from '@/domain/tree/guides'
import type { Viewport, WireLine } from '@/domain/tree/viewport'

export interface ShapeDraft {
  readonly shape: NodeShape
  readonly box: NodeBox
}

export interface EraserRing {
  readonly x: number
  readonly y: number
  readonly r: number
}

export interface FxState {
  readonly guides: readonly GuideLine[]
  readonly wire: WireLine | null
  readonly shape: ShapeDraft | null
  readonly marquee: NodeBox | null
  readonly eraser: EraserRing | null
}

const GUIDE_EDGE = '#38BDF8'
const GUIDE_CENTER = '#0EA5E9'
const GUIDE_W = 1.2
const WIRE_W = 1.9
const WIRE_DOT = 4
const BOX_R = 10
const BOX_W = 2
const HALF = 0.5
const FILL_ALPHA = 0.14
const MARQ_ALPHA = 0.1
const ERASER_ALPHA = 0.12
const ERASER_W = 1.4
const DASH_A = 4
const DASH_B = 3
const WIRE_A = 5
const WIRE_B = 4
const SIZE_OFFSET_Y = 16
const TWO_PI = Math.PI * 2
const SIZE_FONT = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
const CAP_ROUND = 'round'
const ALIGN_RIGHT: CanvasTextAlign = 'right'

// 零 DOM 变更、零布局的 Canvas2D 手势 FX 渲染器：对齐标线 / 拖拽连线 / 绘形预览 / 框选框 / 橡皮擦光标圈
export function paintFx(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  fx: FxState,
  accent: string,
): void {
  ctx.save()
  ctx.translate(vp.x, vp.y)
  ctx.scale(vp.scale, vp.scale)
  _drawGuides(ctx, fx.guides, vp.scale)
  if (fx.wire) {
    _drawWire(ctx, fx.wire, accent, vp.scale)
  }
  if (fx.shape) {
    _drawShape(ctx, fx.shape, accent, vp.scale)
  }
  ctx.restore()
  if (fx.marquee) {
    _drawMarquee(ctx, fx.marquee, accent)
  }
  if (fx.eraser) {
    _drawEraser(ctx, fx.eraser, accent)
  }
}

function _drawGuides(
  ctx: CanvasRenderingContext2D,
  guides: readonly GuideLine[],
  scale: number,
): void {
  if (guides.length === 0) {
    return
  }
  const inv = 1 / (scale || 1)
  ctx.lineWidth = GUIDE_W * inv
  for (const g of guides) {
    const center = g.kind === GUIDE_KIND.CENTER
    ctx.strokeStyle = center ? GUIDE_CENTER : GUIDE_EDGE
    ctx.setLineDash(center ? [] : [DASH_A * inv, DASH_B * inv])
    ctx.beginPath()
    if (g.axis === GUIDE_AXIS.X) {
      ctx.moveTo(g.pos, g.from)
      ctx.lineTo(g.pos, g.to)
    } else {
      ctx.moveTo(g.from, g.pos)
      ctx.lineTo(g.to, g.pos)
    }
    ctx.stroke()
  }
  ctx.setLineDash([])
}

function _drawWire(
  ctx: CanvasRenderingContext2D,
  wire: WireLine,
  accent: string,
  scale: number,
): void {
  const inv = 1 / (scale || 1)
  ctx.strokeStyle = accent
  ctx.fillStyle = accent
  ctx.lineWidth = WIRE_W * inv
  ctx.lineCap = CAP_ROUND
  ctx.setLineDash([WIRE_A * inv, WIRE_B * inv])
  ctx.stroke(new Path2D(wire.d))
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.arc(wire.end.x, wire.end.y, WIRE_DOT * inv, 0, TWO_PI)
  ctx.fill()
}

function _drawShape(
  ctx: CanvasRenderingContext2D,
  draft: ShapeDraft,
  accent: string,
  scale: number,
): void {
  const { box, shape } = draft
  const inv = 1 / (scale || 1)
  ctx.save()
  ctx.strokeStyle = accent
  ctx.fillStyle = accent
  ctx.lineWidth = BOX_W * inv
  ctx.setLineDash(shape === NODE_SHAPE.TEXT ? [DASH_A * inv, DASH_B * inv] : [])
  _traceShape(ctx, shape, box)
  if (shape !== NODE_SHAPE.TEXT) {
    ctx.save()
    ctx.globalAlpha = FILL_ALPHA
    ctx.fill()
    ctx.restore()
  }
  ctx.stroke()
  ctx.setLineDash([])
  _drawSizeTag(ctx, box, accent, inv)
  ctx.restore()
}

function _traceShape(ctx: CanvasRenderingContext2D, shape: NodeShape, box: NodeBox): void {
  ctx.beginPath()
  if (shape === NODE_SHAPE.DIAMOND) {
    const cx = box.x + box.w * HALF
    const cy = box.y + box.h * HALF
    ctx.moveTo(cx, box.y)
    ctx.lineTo(box.x + box.w, cy)
    ctx.lineTo(cx, box.y + box.h)
    ctx.lineTo(box.x, cy)
    ctx.closePath()
    return
  }
  if (shape === NODE_SHAPE.RECT) {
    ctx.rect(box.x, box.y, box.w, box.h)
    return
  }
  const r = shape === NODE_SHAPE.PILL ? Math.min(box.w, box.h) * HALF : Math.min(BOX_R, box.w * HALF, box.h * HALF)
  _roundRect(ctx, box, r)
}

function _roundRect(ctx: CanvasRenderingContext2D, box: NodeBox, radius: number): void {
  const { x, y, w, h } = box
  const r = Math.max(0, Math.min(radius, w * HALF, h * HALF))
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function _drawSizeTag(
  ctx: CanvasRenderingContext2D,
  box: NodeBox,
  accent: string,
  inv: number,
): void {
  ctx.save()
  ctx.translate(box.x + box.w, box.y + box.h + SIZE_OFFSET_Y * inv)
  ctx.scale(inv, inv)
  ctx.font = SIZE_FONT
  ctx.fillStyle = accent
  ctx.textAlign = ALIGN_RIGHT
  ctx.fillText(`${String(Math.round(box.w))} × ${String(Math.round(box.h))}`, 0, 0)
  ctx.restore()
}

function _drawMarquee(ctx: CanvasRenderingContext2D, box: NodeBox, accent: string): void {
  ctx.save()
  ctx.strokeStyle = accent
  ctx.fillStyle = accent
  ctx.lineWidth = 1
  ctx.globalAlpha = MARQ_ALPHA
  ctx.fillRect(box.x, box.y, box.w, box.h)
  ctx.globalAlpha = 1
  ctx.strokeRect(box.x, box.y, box.w, box.h)
  ctx.restore()
}

function _drawEraser(ctx: CanvasRenderingContext2D, ring: EraserRing, accent: string): void {
  ctx.save()
  ctx.strokeStyle = accent
  ctx.fillStyle = accent
  ctx.lineWidth = ERASER_W
  ctx.setLineDash([DASH_A, DASH_B])
  ctx.beginPath()
  ctx.arc(ring.x, ring.y, ring.r, 0, TWO_PI)
  ctx.save()
  ctx.globalAlpha = ERASER_ALPHA
  ctx.fill()
  ctx.restore()
  ctx.stroke()
  ctx.restore()
}
