import { useEffect, useRef, useState } from 'react'
import type { ReactElement, RefObject } from 'react'
import { INK_TOOL } from '@easy-rss/shared'
import type { InkStroke, InkTool, StrokePt } from '@easy-rss/shared'
import type { Point } from '@/domain/board'
import {
  DRAW_MODE,
  hitsStroke,
  markerPath,
  samplePressure,
  simplifyPts,
  strokeOutline,
} from '@/domain/ink'
import type { DrawMode, RawTap } from '@/domain/ink'

export interface InkLayerProps {
  readonly mode: DrawMode
  readonly color: string
  readonly strokes: readonly InkStroke[]
  readonly hostRef: RefObject<HTMLElement | null>
  readonly toLocal: (client: Point) => Point
  readonly onSave: (tool: InkTool, points: readonly StrokePt[]) => void
  readonly onErase: (strokeId: string) => void
  readonly worldSpace?: boolean
}

interface ActiveStroke {
  readonly pointerId: number
  readonly tool: InkTool
  readonly erasing: boolean
  readonly pts: StrokePt[]
  lastTap: RawTap
}

const PEN_TYPE = 'pen'
const TOUCH_TYPE = 'touch'
const MIN_STEP = 1.6
const MARKER_OPACITY = 0.34
const MARKER_W = 14
const PEN_W = 2.8
const CLS_WORLD = 'ink-layer is-world'
const CLS_DOC = 'ink-layer is-doc'
const INTERACT_SEL = 'button, input, textarea, [data-resize], .canvas-dock, .board-tools, .board-zoom'
const EV_DOWN = 'pointerdown'
const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'

// 全区域压感墨水图层（纯组件）：支持 Apple Pencil 压感、鼠标笔锋与 iPad 笔写指移防误触
export function InkLayer(props: InkLayerProps): ReactElement {
  const [livePts, setLivePts] = useState<readonly StrokePt[]>([])
  const [liveTool, setLiveTool] = useState<InkTool>(INK_TOOL.PEN)
  const actRef = useRef<ActiveStroke | null>(null)
  const latestRef = useRef(props)
  latestRef.current = props

  _usePenCatcher(props.hostRef, actRef, latestRef, setLivePts, setLiveTool)

  const drawing = props.mode !== DRAW_MODE.SELECT
  return (
    <svg
      className={props.worldSpace ? CLS_WORLD : CLS_DOC}
      data-draw={drawing || undefined}
      data-mode={props.mode}
      aria-label="Ink annotations"
    >
      {props.strokes.map((item) => (
        <StrokePath key={item.id} stroke={item} />
      ))}
      {livePts.length > 0 ? <LivePath pts={livePts} tool={liveTool} color={props.color} /> : null}
    </svg>
  )
}

function StrokePath({ stroke }: { readonly stroke: InkStroke }): ReactElement {
  if (stroke.tool === INK_TOOL.MARKER) {
    return (
      <path
        className="ink-marker"
        d={markerPath(stroke.points)}
        stroke={stroke.color}
        strokeWidth={stroke.width}
        opacity={MARKER_OPACITY}
      />
    )
  }
  return <path className="ink-pen" d={strokeOutline(stroke.points, stroke.width)} fill={stroke.color} />
}

function LivePath({
  pts,
  tool,
  color,
}: {
  readonly pts: readonly StrokePt[]
  readonly tool: InkTool
  readonly color: string
}): ReactElement {
  if (tool === INK_TOOL.MARKER) {
    return (
      <path
        className="ink-marker"
        d={markerPath(pts)}
        stroke={color}
        strokeWidth={MARKER_W}
        opacity={MARKER_OPACITY}
      />
    )
  }
  return <path className="ink-pen" d={strokeOutline(pts, PEN_W)} fill={color} />
}

function _usePenCatcher(
  hostRef: RefObject<HTMLElement | null>,
  actRef: { current: ActiveStroke | null },
  latestRef: { readonly current: InkLayerProps },
  setLivePts: (pts: readonly StrokePt[]) => void,
  setLiveTool: (tool: InkTool) => void,
): void {
  useEffect(() => {
    const host = hostRef.current
    const onHostDown = (ev: PointerEvent): void => {
      if (_isControl(ev.target) || ev.pointerType === TOUCH_TYPE) {
        return
      }
      const drawOn = latestRef.current.mode !== DRAW_MODE.SELECT
      if (!drawOn && ev.pointerType !== PEN_TYPE) {
        return
      }
      _startStroke(ev, actRef, latestRef.current, setLivePts, setLiveTool)
    }
    const onMove = (ev: PointerEvent): void => _stepStroke(ev, actRef.current, latestRef.current, setLivePts)
    const onUp = (ev: PointerEvent): void => _endStroke(ev, actRef, latestRef.current, setLivePts)

    host?.addEventListener(EV_DOWN, onHostDown, { capture: true })
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_CANCEL, onUp)
    return () => {
      host?.removeEventListener(EV_DOWN, onHostDown, { capture: true })
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_CANCEL, onUp)
    }
  }, [hostRef, actRef, latestRef, setLivePts, setLiveTool])
}

function _startStroke(
  ev: PointerEvent,
  actRef: { current: ActiveStroke | null },
  props: InkLayerProps,
  setLivePts: (pts: readonly StrokePt[]) => void,
  setLiveTool: (tool: InkTool) => void,
): void {
  if (ev.button !== 0) {
    return
  }
  ev.preventDefault()
  ev.stopPropagation()
  const pt = props.toLocal({ x: ev.clientX, y: ev.clientY })
  const erasing = props.mode === DRAW_MODE.ERASER
  if (erasing) {
    _tryErase(pt, props)
  }
  const tool = props.mode === DRAW_MODE.MARKER ? INK_TOOL.MARKER : INK_TOOL.PEN
  const tap: RawTap = { x: pt.x, y: pt.y, t: ev.timeStamp }
  const first: StrokePt = [pt.x, pt.y, samplePressure(ev.pointerType, ev.pressure, null, tap)]
  actRef.current = {
    pointerId: ev.pointerId,
    tool,
    erasing,
    pts: [first],
    lastTap: tap,
  }
  setLiveTool(tool)
  setLivePts(erasing ? [] : [first])
}

function _stepStroke(
  ev: PointerEvent,
  act: ActiveStroke | null,
  props: InkLayerProps,
  setLivePts: (pts: readonly StrokePt[]) => void,
): void {
  if (!act || act.pointerId !== ev.pointerId) {
    return
  }
  ev.preventDefault()
  const pt = props.toLocal({ x: ev.clientX, y: ev.clientY })
  if (act.erasing) {
    _tryErase(pt, props)
    return
  }
  const tap: RawTap = { x: pt.x, y: pt.y, t: ev.timeStamp }
  const pressure = samplePressure(ev.pointerType, ev.pressure, act.lastTap, tap)
  act.pts.push([pt.x, pt.y, pressure])
  act.lastTap = tap
  setLivePts([...act.pts])
}

function _endStroke(
  ev: PointerEvent,
  actRef: { current: ActiveStroke | null },
  props: InkLayerProps,
  setLivePts: (pts: readonly StrokePt[]) => void,
): void {
  const act = actRef.current
  if (!act || act.pointerId !== ev.pointerId) {
    return
  }
  actRef.current = null
  setLivePts([])
  if (act.erasing || act.pts.length === 0) {
    return
  }
  props.onSave(act.tool, simplifyPts(act.pts, MIN_STEP))
}

function _tryErase(pt: Point, props: InkLayerProps): void {
  for (const stroke of props.strokes) {
    if (hitsStroke(stroke.points, pt, stroke.width)) {
      props.onErase(stroke.id)
    }
  }
}

function _isControl(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INTERACT_SEL))
}
