import { INK_TOOL } from '@easy-rss/shared'
import type { InkStroke, InkTool, StrokePt } from '@easy-rss/shared'
import { paintSeg, prepCanvas } from '@/components/board/live/paintInk'
import type { Point } from '@/domain/board'
import { DRAW_MODE, hitsStroke, samplePressure } from '@/domain/ink'
import type { DrawMode, RawTap } from '@/domain/ink'

export interface InkSetup {
  readonly mode: DrawMode
  readonly color: string
  readonly penW: number
  readonly markerW: number
  readonly eraserR: number
  readonly scale: number
}

export interface InkDom {
  readonly host: HTMLElement | null
  readonly svg: SVGSVGElement | null
  readonly live: HTMLCanvasElement | null
}

export interface ActiveInk {
  readonly pointerId: number
  readonly tool: InkTool
  readonly erasing: boolean
  readonly color: string
  readonly scale: number
  readonly liveW: number
  readonly eraseWld: number
  readonly hostRect: DOMRect
  readonly startX: number
  readonly startY: number
  readonly pts: StrokePt[]
  readonly pending: StrokePt[]
  readonly erased: Set<string>
  ctx: CanvasRenderingContext2D | null
  inked: boolean
  lastTap: RawTap
  lastP: number
  lastDraw: StrokePt | null
  rafId: number
}

const MIN_TRAVEL = 3
const PT_P = 2
const OPACITY_ZERO = '0'

export function createActiveInk(
  ev: PointerEvent,
  nodes: InkDom,
  pt: Point,
  hostRect: DOMRect,
  setup: InkSetup,
): ActiveInk {
  const erasing = setup.mode === DRAW_MODE.ERASER
  const tool = setup.mode === DRAW_MODE.MARKER ? INK_TOOL.MARKER : INK_TOOL.PEN
  const tap: RawTap = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp }
  const p0 = samplePressure(ev.pointerType, ev.pressure, null, tap)
  const first: StrokePt = [pt.x, pt.y, p0]
  const viewPt: StrokePt = [ev.clientX - hostRect.left, ev.clientY - hostRect.top, first[PT_P]]
  const baseW = tool === INK_TOOL.MARKER ? setup.markerW : setup.penW
  return {
    pointerId: ev.pointerId,
    tool,
    erasing,
    color: setup.color,
    scale: setup.scale,
    liveW: baseW * setup.scale,
    eraseWld: setup.eraserR / setup.scale,
    hostRect,
    startX: ev.clientX,
    startY: ev.clientY,
    pts: erasing ? [] : [first],
    pending: erasing ? [] : [viewPt],
    erased: new Set(),
    ctx: _openLiveCtx(nodes, erasing, tool),
    inked: false,
    lastTap: tap,
    lastP: p0,
    lastDraw: null,
    rafId: 0,
  }
}

export function recordInkSample(
  sample: PointerEvent,
  pt: Point,
  act: ActiveInk,
): void {
  if (!act.inked && Math.hypot(sample.clientX - act.startX, sample.clientY - act.startY) >= MIN_TRAVEL) {
    act.inked = true
  }
  const tap: RawTap = { x: sample.clientX, y: sample.clientY, t: sample.timeStamp }
  const p = samplePressure(sample.pointerType, sample.pressure, act.lastTap, tap, act.lastP)
  act.pts.push([pt.x, pt.y, p])
  act.pending.push([sample.clientX - act.hostRect.left, sample.clientY - act.hostRect.top, p])
  act.lastTap = tap
  act.lastP = p
}

export function flushInkPaint(act: ActiveInk): void {
  if (!act.ctx || act.pending.length === 0) {
    return
  }
  const style = { tool: act.tool, color: act.color, width: act.liveW }
  for (const pt of act.pending) {
    paintSeg(act.ctx, act.lastDraw, pt, style)
    act.lastDraw = pt
  }
  act.pending.length = 0
}

export function markStrokeErase(
  pt: Point,
  svg: SVGSVGElement | null,
  act: ActiveInk,
  strokes: readonly InkStroke[],
  onHideIds?: (hidden: ReadonlySet<string>) => void,
): void {
  for (const stroke of strokes) {
    if (act.erased.has(stroke.id) || !hitsStroke(stroke.points, pt, stroke.width, act.eraseWld)) {
      continue
    }
    act.erased.add(stroke.id)
    onHideIds?.(new Set(act.erased))
    const node = svg?.querySelector<SVGElement>(`[data-stroke-id="${stroke.id}"]`)
    if (node) {
      node.style.opacity = OPACITY_ZERO
    }
  }
}

export function inkSamples(ev: PointerEvent): readonly PointerEvent[] {
  try {
    const list = ev.getCoalescedEvents()
    return list.length > 0 ? list : [ev]
  } catch {
    return [ev]
  }
}

function _openLiveCtx(nodes: InkDom, erasing: boolean, tool: InkTool): CanvasRenderingContext2D | null {
  if (erasing || !nodes.live || !nodes.host) {
    return null
  }
  return prepCanvas(nodes.live, nodes.host, tool === INK_TOOL.MARKER)?.ctx ?? null
}
