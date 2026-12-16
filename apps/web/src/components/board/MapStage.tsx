import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  RefObject,
  WheelEvent,
} from 'react'
import { Minus, Plus } from 'lucide-react'
import type { BoardScene } from '@/components/board/live/BoardScene'
import { RelOverlay } from '@/components/board/live/RelOverlay'
import type { RelPick } from '@/components/board/live/RelOverlay'
import { MindCard } from '@/components/board/MindCard'
import type { NodeActions, NodeVisual } from '@/components/board/MindCard'
import type { Point } from '@/domain/board'
import type { FrameRect, MapLayout } from '@/domain/tree/layout'
import { scaleLabel } from '@/domain/tree/viewport'
import type { RelLine, Viewport } from '@/domain/tree/viewport'

export interface MapStageProps {
  readonly title: string
  readonly theme: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly liveInkRef: RefObject<HTMLCanvasElement | null>
  readonly scene: BoardScene
  readonly shapeActive: boolean
  readonly layout: MapLayout
  readonly relEdges: readonly RelLine[]
  readonly viewport: Viewport
  readonly canvasW: number
  readonly canvasH: number
  readonly panAnimMs: number
  readonly panning: boolean
  readonly dock?: ReactNode
  readonly inkLayer?: ReactNode
  readonly visualOf: (nodeId: string) => NodeVisual
  readonly actions: NodeActions
  readonly onCanvasDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onCanvasClick: () => void
  readonly onWheel: (ev: WheelEvent<HTMLDivElement>) => void
  readonly onZoomStep: (zoomIn: boolean) => void
  readonly onFit: () => void
  readonly onDropRel: (edgeId: string) => void
  readonly onEditRel: (edgeId: string, label: string) => void
}

interface FrameStyle extends CSSProperties {
  readonly '--tag'?: string
}

interface StageRelCtl {
  readonly relPick: RelPick | null
  readonly hoverId: string | null
  readonly selectRel: (rel: RelLine, editing: boolean) => void
  readonly closeRel: () => void
  readonly events: {
    readonly onPointerDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
    readonly onPointerMove: (ev: ReactPointerEvent<HTMLDivElement>) => void
    readonly onPointerLeave: () => void
    readonly onClick: (ev: ReactMouseEvent<HTMLDivElement>) => void
    readonly onDoubleClick: (ev: ReactMouseEvent<HTMLDivElement>) => void
  }
}

const ZOOM_ICON = 16
const MID_BTN = 1
const CLICK_SLOP = 5
const PX = 'px'
const FLAG_ON = '1'
const ATTR_REL_HIT = 'relHit'
const TRANS_NONE = 'none'
const CLS_CANVAS = 'board-canvas'
const CLS_CANVAS_PAN = 'board-canvas is-panning'
const TOOL_SHAPE = 'shape'
const EV_RESIZE = 'resize'
const EV_FS = 'fullscreenchange'

export function MapStage(props: MapStageProps): ReactElement {
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const fxRef = useRef<HTMLCanvasElement | null>(null)
  const rel = _useStageRel(props)

  _useSceneSync(props, baseRef, fxRef)

  return (
    <>
      <div
        ref={props.canvasRef}
        className={props.panning ? CLS_CANVAS_PAN : CLS_CANVAS}
        data-tool={props.shapeActive ? TOOL_SHAPE : undefined}
        {...rel.events}
        onAuxClick={(ev) => { if (ev.button === MID_BTN) { ev.preventDefault() } }}
        onWheel={props.onWheel}
      >
        {props.dock}
        <canvas ref={baseRef} className="board-stage-canvas" aria-hidden="true" />
        <WorldHost props={props} rel={rel} />
        <canvas ref={fxRef} className="board-fx-canvas" aria-hidden="true" />
        <canvas ref={props.liveInkRef} className="ink-live" aria-hidden="true" />
      </div>
      <ZoomControls scale={props.viewport.scale} onZoomStep={props.onZoomStep} onFit={props.onFit} />
    </>
  )
}

function _useStageRel(props: MapStageProps): StageRelCtl {
  const [relPick, setRelPick] = useState<RelPick | null>(null)
  const [hoverId, setHover] = useState<string | null>(null)
  const downRef = useRef<Point | null>(null)
  const hover = _useRelHover(props, setHover)
  const selectRel = useCallback((item: RelLine, editing: boolean): void => {
    props.onCanvasClick()
    setRelPick({ id: item.id, fromId: item.fromId, toId: item.toId, editing })
  }, [props])
  const closeRel = useCallback((): void => { setRelPick(null) }, [])
  const onPointerDown = (ev: ReactPointerEvent<HTMLDivElement>): void => {
    downRef.current = { x: ev.clientX, y: ev.clientY }
    props.onCanvasDown(ev)
  }
  const onClick = (ev: ReactMouseEvent<HTMLDivElement>): void => {
    if (_movedPastSlop(downRef.current, ev)) {
      return
    }
    setRelPick(null)
    if (props.shapeActive) {
      return
    }
    const hit = _hitStageRel(ev, props)
    if (!hit) {
      props.onCanvasClick()
      return
    }
    if (ev.altKey) { props.onDropRel(hit.id) } else { selectRel(hit, false) }
  }
  const onDoubleClick = (ev: ReactMouseEvent<HTMLDivElement>): void => {
    const hit = props.shapeActive ? null : _hitStageRel(ev, props)
    if (hit) {
      selectRel(hit, true)
    }
  }
  const events = { onPointerDown, onClick, onDoubleClick, ...hover }
  return {
    relPick,
    hoverId,
    selectRel,
    closeRel,
    events,
  }
}

function _hitStageRel(ev: ReactMouseEvent<HTMLDivElement>, props: MapStageProps): RelLine | null {
  if (!_isBlankStage(ev.target, ev.currentTarget, props.worldRef.current)) {
    return null
  }
  return props.scene.hitRel({ x: ev.clientX, y: ev.clientY })
}

function _useRelHover(
  props: MapStageProps,
  setHover: (fn: (prev: string | null) => string | null) => void,
): {
  readonly onPointerMove: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onPointerLeave: () => void
} {
  const rafRef = useRef(0)
  const ptRef = useRef<Point>({ x: 0, y: 0 })
  useEffect(() => () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
    }
  }, [])
  const clear = useCallback((): void => {
    if (props.canvasRef.current) {
      delete props.canvasRef.current.dataset[ATTR_REL_HIT]
    }
    setHover((prev) => (prev === null ? prev : null))
  }, [props.canvasRef, setHover])

  const onMove = (ev: ReactPointerEvent<HTMLDivElement>): void => {
    if (ev.buttons !== 0 || props.panning || props.shapeActive) {
      return
    }
    if (!_isBlankStage(ev.target, ev.currentTarget, props.worldRef.current)) {
      clear()
      return
    }
    ptRef.current = { x: ev.clientX, y: ev.clientY }
    if (rafRef.current) {
      return
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      const nextId = props.scene.hitRel(ptRef.current)?.id ?? null
      const el = props.canvasRef.current
      if (el) {
        if (nextId) { el.dataset[ATTR_REL_HIT] = FLAG_ON } else { delete el.dataset[ATTR_REL_HIT] }
      }
      setHover((prev) => (prev === nextId ? prev : nextId))
    })
  }
  return { onPointerMove: onMove, onPointerLeave: clear }
}

function _isBlankStage(target: EventTarget | null, stage: HTMLDivElement, world: HTMLDivElement | null): boolean {
  return target === stage || target === world
}

function _movedPastSlop(down: Point | null, ev: ReactMouseEvent<HTMLDivElement>): boolean {
  return down !== null && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) >= CLICK_SLOP
}

function _useSceneSync(
  props: MapStageProps,
  baseRef: RefObject<HTMLCanvasElement | null>,
  fxRef: RefObject<HTMLCanvasElement | null>,
): void {
  const { scene, canvasRef, worldRef, layout, relEdges, viewport, canvasW, canvasH, theme } = props
  useEffect(() => {
    scene.mount(canvasRef.current, worldRef.current, baseRef.current, fxRef.current)
  }, [scene, canvasRef, worldRef, baseRef, fxRef])
  useEffect(() => { scene.syncSize() }, [scene, canvasW, canvasH])
  useEffect(() => {
    const sync = (): void => { scene.syncSize() }
    window.addEventListener(EV_RESIZE, sync)
    document.addEventListener(EV_FS, sync)
    return () => {
      window.removeEventListener(EV_RESIZE, sync)
      document.removeEventListener(EV_FS, sync)
    }
  }, [scene])
  useEffect(() => { scene.setStatic(layout.spots, layout.edges, relEdges) }, [scene, layout, relEdges])
  useEffect(() => { scene.setVp(viewport) }, [scene, viewport])
  useEffect(() => { scene.refreshColors() }, [scene, theme])
}

function WorldHost({ props, rel }: { readonly props: MapStageProps; readonly rel: StageRelCtl }): ReactElement {
  const { layout, viewport } = props
  const style: CSSProperties = {
    transform: `translate3d(${String(viewport.x)}${PX}, ${String(viewport.y)}${PX}, 0) scale(${String(viewport.scale)})`,
    transition: props.panAnimMs > 0 ? `transform ${String(props.panAnimMs)}ms var(--ease-out)` : TRANS_NONE,
  }
  return (
    <div ref={props.worldRef} className="board-world" role="tree" aria-label={props.title} aria-multiselectable="true" style={style}>
      <FrameLayer frames={layout.frames} />
      <RelOverlay
        items={props.relEdges}
        pick={rel.relPick}
        hoverId={rel.hoverId}
        onSelect={rel.selectRel}
        onClose={rel.closeRel}
        onSave={props.onEditRel}
        onDrop={props.onDropRel}
      />
      {layout.items.map((spot) => (
        <MindCard key={spot.id} spot={spot} state={props.visualOf(spot.id)} actions={props.actions} />
      ))}
      {props.inkLayer}
    </div>
  )
}

function FrameLayer({ frames }: { readonly frames: readonly FrameRect[] }): ReactElement {
  return (
    <>
      {frames.map((frame) => {
        const style: FrameStyle = {
          left: `${String(frame.x)}${PX}`,
          top: `${String(frame.y)}${PX}`,
          width: `${String(frame.w)}${PX}`,
          height: `${String(frame.h)}${PX}`,
          '--tag': frame.tag,
        }
        return <div key={frame.id} className="board-frame" data-frame={frame.id} style={style} />
      })}
    </>
  )
}

function ZoomControls({ scale, onZoomStep, onFit }: { readonly scale: number; readonly onZoomStep: (zoomIn: boolean) => void; readonly onFit: () => void }): ReactElement {
  return (
    <div className="board-zoom">
      <button type="button" aria-label="Zoom out" onClick={() => onZoomStep(false)}><Minus size={ZOOM_ICON} /></button>
      <button type="button" aria-label="Fit tree" onClick={onFit}>{scaleLabel(scale)}</button>
      <button type="button" aria-label="Zoom in" onClick={() => onZoomStep(true)}><Plus size={ZOOM_ICON} /></button>
    </div>
  )
}
