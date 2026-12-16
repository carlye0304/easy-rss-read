import { useEffect, useRef } from 'react'
import type { ReactElement, RefObject } from 'react'
import { INK_TOOL } from '@easy-rss/shared'
import type { InkStroke, InkTool, StrokePt } from '@easy-rss/shared'
import type { EraserRing } from '@/components/board/live/boardFx'
import { clearCanvas, paintSeg, prepCanvas } from '@/components/board/live/paintInk'
import { StrokeList } from '@/components/board/live/StrokeList'
import type { Point } from '@/domain/board'
import { DRAW_MODE, hitsStroke, samplePressure, simplifyPts } from '@/domain/ink'
import type { DrawMode, RawTap } from '@/domain/ink'

export interface InkLayerProps {
  readonly mode: DrawMode
  readonly color: string
  readonly penW: number
  readonly markerW: number
  readonly eraserR: number
  readonly strokes: readonly InkStroke[]
  readonly hostRef: RefObject<HTMLElement | null>
  readonly liveCanvasRef?: RefObject<HTMLCanvasElement | null>
  readonly toLocal: (client: Point, hostRect: DOMRect) => Point
  readonly getScale?: () => number
  readonly onSave: (tool: InkTool, points: readonly StrokePt[]) => void
  readonly onErase: (strokeIds: readonly string[]) => void
  readonly onHideIds?: (hidden: ReadonlySet<string>) => void
  readonly onEraserRing?: (ring: EraserRing | null) => void
  readonly worldSpace?: boolean
  readonly hideSvg?: boolean
  readonly disabled?: boolean
}

interface InkNodes {
  readonly host: HTMLElement | null
  readonly svg: SVGSVGElement | null
  readonly live: HTMLCanvasElement | null
}

interface ActiveInk {
  readonly pointerId: number
  readonly tool: InkTool
  readonly erasing: boolean
  readonly color: string
  readonly liveW: number
  readonly eraseWld: number
  readonly hostRect: DOMRect
  readonly pts: StrokePt[]
  readonly pending: StrokePt[]
  readonly erased: Set<string>
  ctx: CanvasRenderingContext2D | null
  lastTap: RawTap
  lastDraw: StrokePt | null
  rafId: number
}

const PEN_TYPE = 'pen'
const TOUCH_TYPE = 'touch'
const MIN_STEP = 1.6
const PT_P = 2
const OPACITY_ZERO = '0'
const CLS_WORLD = 'ink-layer is-world'
const CLS_DOC = 'ink-layer is-doc'
const INTERACT_SEL = 'button, input, textarea, [data-resize], .canvas-dock, .dock-sub, .board-tools, .board-zoom'
const EV_DOWN = 'pointerdown'
const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'
const EV_LEAVE = 'pointerleave'

// 压感手绘与橡皮擦层：鼠标和触控笔都可直接书写，并可调节笔粗细与橡皮擦范围
export function InkLayer(props: InkLayerProps): ReactElement {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const ownLiveRef = useRef<HTMLCanvasElement | null>(null)
  const liveRef = props.liveCanvasRef ?? ownLiveRef
  const actRef = useRef<ActiveInk | null>(null)
  const latestRef = useRef(props)
  latestRef.current = props

  _usePenCatcher(props.hostRef, svgRef, liveRef, actRef, latestRef)
  useEffect(() => {
    if (props.disabled || props.mode !== DRAW_MODE.ERASER) {
      props.onEraserRing?.(null)
    }
  }, [props.disabled, props.mode, props.onEraserRing])

  const drawing = !props.disabled && props.mode !== DRAW_MODE.SELECT
  if (props.hideSvg) {
    return <span className="ink-flag" data-draw={drawing || undefined} data-mode={props.mode} aria-hidden="true" />
  }
  return (
    <>
      <svg ref={svgRef} className={props.worldSpace ? CLS_WORLD : CLS_DOC} data-draw={drawing || undefined} data-mode={props.mode} aria-label="Ink annotations">
        <StrokeList strokes={props.strokes} />
      </svg>
      {props.liveCanvasRef ? null : <canvas ref={ownLiveRef} className="ink-live" aria-hidden="true" />}
    </>
  )
}

function _usePenCatcher(
  hostRef: RefObject<HTMLElement | null>,
  svgRef: RefObject<SVGSVGElement | null>,
  liveRef: RefObject<HTMLCanvasElement | null>,
  actRef: { current: ActiveInk | null },
  latestRef: { readonly current: InkLayerProps },
): void {
  useEffect(() => {
    const host = hostRef.current
    const onDown = (ev: PointerEvent): void => _onDown(ev, { host, svg: svgRef.current, live: liveRef.current }, actRef, latestRef.current)
    const onMove = (ev: PointerEvent): void => _onMove(ev, host, svgRef.current, actRef.current, latestRef.current)
    const onUp = (ev: PointerEvent): void => _onUp(ev, liveRef.current, actRef, latestRef.current)
    const onLeave = (): void => { latestRef.current.onEraserRing?.(null) }
    host?.addEventListener(EV_DOWN, onDown, { capture: true })
    host?.addEventListener(EV_LEAVE, onLeave)
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_CANCEL, onUp)
    return () => {
      host?.removeEventListener(EV_DOWN, onDown, { capture: true })
      host?.removeEventListener(EV_LEAVE, onLeave)
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_CANCEL, onUp)
    }
  }, [hostRef, svgRef, liveRef, actRef, latestRef])
}

function _canStart(ev: PointerEvent, host: HTMLElement | null, props: InkLayerProps): boolean {
  if (!host || props.disabled || _isControl(ev.target) || ev.pointerType === TOUCH_TYPE || ev.button !== 0) {
    return false
  }
  return props.mode !== DRAW_MODE.SELECT || ev.pointerType === PEN_TYPE
}

function _onDown(ev: PointerEvent, nodes: InkNodes, actRef: { current: ActiveInk | null }, props: InkLayerProps): void {
  if (!_canStart(ev, nodes.host, props) || !nodes.host) {
    return
  }
  ev.preventDefault()
  ev.stopPropagation()
  const hostRect = nodes.host.getBoundingClientRect()
  const pt = props.toLocal({ x: ev.clientX, y: ev.clientY }, hostRect)
  const act = _makeInk(ev, nodes, pt, hostRect, props)
  actRef.current = act
  if (act.erasing) {
    _showRing(ev, hostRect, props)
    _markErase(pt, nodes.svg, act, props)
  } else {
    _flushPaint(act)
  }
}

function _makeInk(ev: PointerEvent, nodes: InkNodes, pt: Point, hostRect: DOMRect, props: InkLayerProps): ActiveInk {
  const erasing = props.mode === DRAW_MODE.ERASER
  const tool = props.mode === DRAW_MODE.MARKER ? INK_TOOL.MARKER : INK_TOOL.PEN
  const scale = props.getScale?.() ?? 1
  const tap: RawTap = { x: pt.x, y: pt.y, t: ev.timeStamp }
  const first: StrokePt = [pt.x, pt.y, samplePressure(ev.pointerType, ev.pressure, null, tap)]
  const viewPt: StrokePt = [ev.clientX - hostRect.left, ev.clientY - hostRect.top, first[PT_P]]
  const liveW = (tool === INK_TOOL.MARKER ? props.markerW : props.penW) * scale
  return {
    pointerId: ev.pointerId,
    tool,
    erasing,
    color: props.color,
    liveW,
    eraseWld: props.eraserR / (scale || 1),
    hostRect,
    pts: erasing ? [] : [first],
    pending: erasing ? [] : [viewPt],
    erased: new Set(),
    ctx: _openLiveCtx(nodes, erasing, tool),
    lastTap: tap,
    lastDraw: null,
    rafId: 0,
  }
}

function _openLiveCtx(nodes: InkNodes, erasing: boolean, tool: InkTool): CanvasRenderingContext2D | null {
  if (erasing || !nodes.live || !nodes.host) {
    return null
  }
  return prepCanvas(nodes.live, nodes.host, tool === INK_TOOL.MARKER)?.ctx ?? null
}

function _onMove(ev: PointerEvent, host: HTMLElement | null, svg: SVGSVGElement | null, act: ActiveInk | null, props: InkLayerProps): void {
  if (!act) {
    _hoverEraser(ev, host, props)
    return
  }
  if (act.pointerId !== ev.pointerId) {
    return
  }
  ev.preventDefault()
  for (const sample of _samplesOf(ev)) {
    const pt = props.toLocal({ x: sample.clientX, y: sample.clientY }, act.hostRect)
    if (act.erasing) {
      _markErase(pt, svg, act, props)
      continue
    }
    const tap: RawTap = { x: pt.x, y: pt.y, t: sample.timeStamp }
    const p = samplePressure(sample.pointerType, sample.pressure, act.lastTap, tap)
    act.pts.push([pt.x, pt.y, p])
    act.pending.push([sample.clientX - act.hostRect.left, sample.clientY - act.hostRect.top, p])
    act.lastTap = tap
  }
  _afterMove(ev, act, props)
}

function _afterMove(ev: PointerEvent, act: ActiveInk, props: InkLayerProps): void {
  if (act.erasing) {
    _showRing(ev, act.hostRect, props)
  } else if (act.rafId === 0) {
    act.rafId = requestAnimationFrame(() => {
      act.rafId = 0
      _flushPaint(act)
    })
  }
}

function _onUp(ev: PointerEvent, live: HTMLCanvasElement | null, actRef: { current: ActiveInk | null }, props: InkLayerProps): void {
  const act = actRef.current
  if (!act || act.pointerId !== ev.pointerId) {
    return
  }
  if (act.rafId) {
    cancelAnimationFrame(act.rafId)
  }
  actRef.current = null
  clearCanvas(live)
  if (act.erasing) {
    props.onHideIds?.(new Set())
    if (act.erased.size > 0) {
      props.onErase([...act.erased])
    }
    return
  }
  if (act.pts.length > 0) {
    props.onSave(act.tool, simplifyPts(act.pts, MIN_STEP))
  }
}

function _samplesOf(ev: PointerEvent): readonly PointerEvent[] {
  try {
    const list = ev.getCoalescedEvents()
    return list.length > 0 ? list : [ev]
  } catch {
    return [ev]
  }
}

function _hoverEraser(ev: PointerEvent, host: HTMLElement | null, props: InkLayerProps): void {
  if (!host || !props.onEraserRing || props.disabled || props.mode !== DRAW_MODE.ERASER) {
    return
  }
  if (_isControl(ev.target)) {
    props.onEraserRing(null)
    return
  }
  const rect = host.getBoundingClientRect()
  const inside = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom
  props.onEraserRing(inside ? { x: ev.clientX - rect.left, y: ev.clientY - rect.top, r: props.eraserR } : null)
}

function _showRing(ev: PointerEvent, rect: DOMRect, props: InkLayerProps): void {
  props.onEraserRing?.({ x: ev.clientX - rect.left, y: ev.clientY - rect.top, r: props.eraserR })
}

function _flushPaint(act: ActiveInk): void {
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

function _markErase(pt: Point, svg: SVGSVGElement | null, act: ActiveInk, props: InkLayerProps): void {
  for (const stroke of props.strokes) {
    if (act.erased.has(stroke.id) || !hitsStroke(stroke.points, pt, stroke.width, act.eraseWld)) {
      continue
    }
    act.erased.add(stroke.id)
    props.onHideIds?.(new Set(act.erased))
    const node = svg?.querySelector<SVGElement>(`[data-stroke-id="${stroke.id}"]`)
    if (node) {
      node.style.opacity = OPACITY_ZERO
    }
  }
}

function _isControl(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INTERACT_SEL))
}
