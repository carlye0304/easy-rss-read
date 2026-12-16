import { useEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  FormEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  RefObject,
  WheelEvent,
} from 'react'
import { Minus, Plus } from 'lucide-react'
import type { BoardScene } from '@/components/board/live/BoardScene'
import { MindCard } from '@/components/board/MindCard'
import type { NodeActions, NodeVisual } from '@/components/board/MindCard'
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

const ZOOM_ICON = 16
const PX = 'px'
const TRANS_NONE = 'none'
const CLS_CANVAS = 'board-canvas'
const CLS_CANVAS_PAN = 'board-canvas is-panning'
const KEY_ESC = 'Escape'
const LBL_MAX = 40
const TOOL_SHAPE = 'shape'
const EV_RESIZE = 'resize'
const EV_FS = 'fullscreenchange'

export function MapStage(props: MapStageProps): ReactElement {
  const [editRel, setEditRel] = useState<RelLine | null>(null)
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const fxRef = useRef<HTMLCanvasElement | null>(null)

  _useSceneSync(props, baseRef, fxRef)

  const handleClick = (ev: ReactMouseEvent<HTMLDivElement>): void => {
    setEditRel(null)
    if (props.shapeActive) {
      return
    }
    if (ev.target === ev.currentTarget) {
      const hit = props.scene.hitRel({ x: ev.clientX, y: ev.clientY })
      if (hit) {
        if (ev.altKey) { props.onDropRel(hit.id) } else { setEditRel(hit) }
        return
      }
    }
    props.onCanvasClick()
  }

  return (
    <>
      <div
        ref={props.canvasRef}
        className={props.panning ? CLS_CANVAS_PAN : CLS_CANVAS}
        data-tool={props.shapeActive ? TOOL_SHAPE : undefined}
        onPointerDown={props.onCanvasDown}
        onClick={handleClick}
        onWheel={props.onWheel}
      >
        {props.dock}
        <canvas ref={baseRef} className="board-stage-canvas" aria-hidden="true" />
        <WorldHost props={props} editRel={editRel} onPickRel={setEditRel} />
        <canvas ref={fxRef} className="board-fx-canvas" aria-hidden="true" />
        <canvas ref={props.liveInkRef} className="ink-live" aria-hidden="true" />
      </div>
      <ZoomControls scale={props.viewport.scale} onZoomStep={props.onZoomStep} onFit={props.onFit} />
    </>
  )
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

  useEffect(() => {
    scene.syncSize()
  }, [scene, canvasW, canvasH])

  useEffect(() => {
    const sync = (): void => { scene.syncSize() }
    window.addEventListener(EV_RESIZE, sync)
    document.addEventListener(EV_FS, sync)
    return () => {
      window.removeEventListener(EV_RESIZE, sync)
      document.removeEventListener(EV_FS, sync)
    }
  }, [scene])

  useEffect(() => {
    scene.setStatic(layout.spots, layout.edges, relEdges)
  }, [scene, layout, relEdges])

  useEffect(() => {
    scene.setVp(viewport)
  }, [scene, viewport])

  useEffect(() => {
    scene.refreshColors()
  }, [scene, theme])
}

function WorldHost({
  props,
  editRel,
  onPickRel,
}: {
  readonly props: MapStageProps
  readonly editRel: RelLine | null
  readonly onPickRel: (rel: RelLine | null) => void
}): ReactElement {
  const { layout, viewport } = props
  const style: CSSProperties = {
    transform: `translate3d(${String(viewport.x)}${PX}, ${String(viewport.y)}${PX}, 0) scale(${String(viewport.scale)})`,
    transition: props.panAnimMs > 0 ? `transform ${String(props.panAnimMs)}ms var(--ease-out)` : TRANS_NONE,
  }
  return (
    <div ref={props.worldRef} className="board-world" role="tree" aria-label={props.title} aria-multiselectable="true" style={style}>
      <FrameLayer frames={layout.frames} />
      <RelLabels items={props.relEdges} editId={editRel?.id ?? null} onPick={onPickRel} />
      {editRel ? (
        <EdgeLabelForm
          rel={editRel}
          onSave={(val) => {
            onPickRel(null)
            props.onEditRel(editRel.id, val)
          }}
          onCancel={() => { onPickRel(null) }}
        />
      ) : null}
      {layout.items.map((spot) => (
        <MindCard
          key={spot.id}
          spot={spot}
          state={props.visualOf(spot.id)}
          actions={props.actions}
        />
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

function RelLabels({
  items,
  editId,
  onPick,
}: {
  readonly items: readonly RelLine[]
  readonly editId: string | null
  readonly onPick: (rel: RelLine) => void
}): ReactElement {
  return (
    <>
      {items.map((rel) => (!rel.label || rel.id === editId ? null : (
        <button
          key={rel.id}
          type="button"
          data-rel-id={rel.id}
          className="board-rel-lbl"
          style={{ left: `${String(rel.mid.x)}${PX}`, top: `${String(rel.mid.y)}${PX}` }}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation()
            onPick(rel)
          }}
        >
          {rel.label}
        </button>
      )))}
    </>
  )
}

function EdgeLabelForm({
  rel,
  onSave,
  onCancel,
}: {
  readonly rel: RelLine
  readonly onSave: (val: string) => void
  readonly onCancel: () => void
}): ReactElement {
  const [val, setVal] = useState(rel.label)
  const submit = (ev: FormEvent): void => {
    ev.preventDefault()
    onSave(val.trim())
  }
  return (
    <form className="board-rel-edit" style={{ left: `${String(rel.mid.x)}${PX}`, top: `${String(rel.mid.y)}${PX}` }} onSubmit={submit} onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => ev.stopPropagation()}>
      <input autoFocus data-content="" aria-label="Edge label" maxLength={LBL_MAX} value={val} onChange={(ev) => setVal(ev.target.value)} onBlur={() => onSave(val.trim())} onKeyDown={(ev) => {
        ev.stopPropagation()
        if (ev.key === KEY_ESC) { onCancel() }
      }} />
    </form>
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
