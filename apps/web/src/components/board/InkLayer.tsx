import { useEffect, useRef } from 'react'
import type { ReactElement, RefObject } from 'react'
import type { InkStroke, InkTool, StrokePt } from '@easy-rss/shared'
import type { EraserRing } from '@/components/board/live/boardFx'
import {
  createActiveInk,
  flushInkPaint,
  inkSamples,
  markStrokeErase,
  recordInkSample,
} from '@/components/board/live/inkSession'
import type { ActiveInk, InkDom } from '@/components/board/live/inkSession'
import {
  clearCanvas,
  deferClearInk,
  makeHoverCache,
  queueHoverRing,
  stopHoverRafs,
} from '@/components/board/live/paintInk'
import type { HoverCache } from '@/components/board/live/paintInk'
import { StrokeList } from '@/components/board/live/StrokeList'
import type { Point } from '@/domain/board'
import { DRAW_MODE, simplifyPts } from '@/domain/ink'
import type { DrawMode } from '@/domain/ink'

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

interface InkBag {
  act: ActiveInk | null
  readonly cache: HoverCache
}

const TOUCH_TYPE = 'touch'
const MIN_STEP = 1.6
const MIN_PTS = 2
const CLS_WORLD = 'ink-layer is-world'
const CLS_DOC = 'ink-layer is-doc'
const INTERACT_SEL = 'button, input, textarea, [data-resize], .canvas-dock, .dock-sub, .board-tools, .board-zoom'
const EV_DOWN = 'pointerdown'
const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'
const EV_LEAVE = 'pointerleave'

// 压感手绘与橡皮擦层：过滤原地误触小点，双帧等待消除抬笔闪烁，保持实时预览与保存矢量一致
export function InkLayer(props: InkLayerProps): ReactElement {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const ownLiveRef = useRef<HTMLCanvasElement | null>(null)
  const liveRef = props.liveCanvasRef ?? ownLiveRef
  const bagRef = useRef<InkBag>({ act: null, cache: makeHoverCache() })
  const latestRef = useRef(props)
  latestRef.current = props

  _usePenCatcher(props.hostRef, svgRef, liveRef, bagRef, latestRef)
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
  bagRef: { readonly current: InkBag },
  latestRef: { readonly current: InkLayerProps },
): void {
  useEffect(() => {
    const host = hostRef.current
    const bag = bagRef.current
    const onDown = (ev: PointerEvent): void => _onDown(ev, { host, svg: svgRef.current, live: liveRef.current }, bag, latestRef.current)
    const onMove = (ev: PointerEvent): void => _onMove(ev, host, svgRef.current, bag, latestRef.current)
    const onUp = (ev: PointerEvent): void => _onUp(ev, liveRef.current, bag, latestRef.current)
    const onLeave = (): void => { latestRef.current.onEraserRing?.(null) }
    host?.addEventListener(EV_DOWN, onDown, { capture: true })
    host?.addEventListener(EV_LEAVE, onLeave)
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_CANCEL, onUp)
    return () => {
      stopHoverRafs(bag.cache)
      host?.removeEventListener(EV_DOWN, onDown, { capture: true })
      host?.removeEventListener(EV_LEAVE, onLeave)
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_CANCEL, onUp)
    }
  }, [hostRef, svgRef, liveRef, bagRef, latestRef])
}

function _canStart(ev: PointerEvent, host: HTMLElement | null, props: InkLayerProps): boolean {
  if (!host || props.disabled || _isControl(ev.target) || ev.pointerType === TOUCH_TYPE || ev.button !== 0) {
    return false
  }
  return props.mode !== DRAW_MODE.SELECT
}

function _onDown(ev: PointerEvent, nodes: InkDom, bag: InkBag, props: InkLayerProps): void {
  if (!_canStart(ev, nodes.host, props) || !nodes.host) {
    return
  }
  ev.preventDefault()
  ev.stopPropagation()
  if (bag.cache.clearRaf) {
    cancelAnimationFrame(bag.cache.clearRaf)
    bag.cache.clearRaf = 0
  }
  const hostRect = nodes.host.getBoundingClientRect()
  bag.cache.hovRect = hostRect
  bag.cache.hovAt = ev.timeStamp
  const pt = props.toLocal({ x: ev.clientX, y: ev.clientY }, hostRect)
  const scale = props.getScale?.() ?? 1
  const act = createActiveInk(ev, nodes, pt, hostRect, {
    mode: props.mode,
    color: props.color,
    penW: props.penW,
    markerW: props.markerW,
    eraserR: props.eraserR,
    scale,
  })
  bag.act = act
  if (act.erasing) {
    _showRing(ev, hostRect, props)
    markStrokeErase(pt, nodes.svg, act, props.strokes, props.onHideIds)
  }
}

function _onMove(ev: PointerEvent, host: HTMLElement | null, svg: SVGSVGElement | null, bag: InkBag, props: InkLayerProps): void {
  const { act } = bag
  if (!act) {
    _hoverEraser(ev, host, bag, props)
    return
  }
  if (act.pointerId !== ev.pointerId) {
    return
  }
  ev.preventDefault()
  for (const sample of inkSamples(ev)) {
    const pt = props.toLocal({ x: sample.clientX, y: sample.clientY }, act.hostRect)
    if (act.erasing) {
      markStrokeErase(pt, svg, act, props.strokes, props.onHideIds)
    } else {
      recordInkSample(sample, pt, act)
    }
  }
  _afterMove(ev, act, props)
}

function _afterMove(ev: PointerEvent, act: ActiveInk, props: InkLayerProps): void {
  if (act.erasing) {
    _showRing(ev, act.hostRect, props)
  } else if (act.inked && act.rafId === 0) {
    act.rafId = requestAnimationFrame(() => {
      act.rafId = 0
      flushInkPaint(act)
    })
  }
}

function _onUp(ev: PointerEvent, live: HTMLCanvasElement | null, bag: InkBag, props: InkLayerProps): void {
  const { act } = bag
  if (!act || act.pointerId !== ev.pointerId) {
    return
  }
  if (act.rafId) {
    cancelAnimationFrame(act.rafId)
  }
  bag.act = null
  if (act.erasing) {
    clearCanvas(live)
    props.onHideIds?.(new Set())
    if (act.erased.size > 0) {
      props.onErase([...act.erased])
    }
    return
  }
  if (!act.inked || act.pts.length < MIN_PTS) {
    clearCanvas(live)
    return
  }
  flushInkPaint(act)
  props.onSave(act.tool, simplifyPts(act.pts, MIN_STEP / act.scale))
  deferClearInk(live, bag.cache, () => bag.act === null)
}

function _hoverEraser(ev: PointerEvent, host: HTMLElement | null, bag: InkBag, props: InkLayerProps): void {
  if (!host || !props.onEraserRing || props.disabled || props.mode !== DRAW_MODE.ERASER) {
    return
  }
  if (_isControl(ev.target)) {
    props.onEraserRing(null)
    return
  }
  queueHoverRing(ev, host, bag.cache, props.eraserR, props.onEraserRing)
}

function _showRing(ev: PointerEvent, rect: DOMRect, props: InkLayerProps): void {
  props.onEraserRing?.({ x: ev.clientX - rect.left, y: ev.clientY - rect.top, r: props.eraserR })
}

function _isControl(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INTERACT_SEL))
}
