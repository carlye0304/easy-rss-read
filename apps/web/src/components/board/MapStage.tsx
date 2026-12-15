import { useState } from 'react'
import type {
  CSSProperties,
  FormEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  RefObject,
  WheelEvent,
} from 'react'
import { Minus, Plus } from 'lucide-react'
import { MindCard } from '@/components/board/MindCard'
import type { NodeActions, NodeVisual } from '@/components/board/MindCard'
import type { NodeBox } from '@/domain/board'
import { GUIDE_AXIS } from '@/domain/tree/guides'
import type { GuideLine, LiveBox } from '@/domain/tree/guides'
import type { FrameRect, MapLayout, TreeEdge } from '@/domain/tree/layout'
import { scaleLabel } from '@/domain/tree/viewport'
import type { RelLine, Viewport, WireLine } from '@/domain/tree/viewport'

export interface MapStageProps {
  readonly title: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly layout: MapLayout
  readonly relEdges: readonly RelLine[]
  readonly guides: readonly GuideLine[]
  readonly liveBox: LiveBox | null
  readonly wire: WireLine | null
  readonly marquee: NodeBox | null
  readonly viewport: Viewport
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
  readonly onNewTopic: () => void
}

interface FrameStyle extends CSSProperties {
  readonly '--tag'?: string
}

const ZOOM_ICON = 16
const EMPTY_ICON = 24
const PX = 'px'
const WIRE_DOT_R = 4
const TRANS_NONE = 'none'
const CLS_CANVAS = 'board-canvas'
const CLS_CANVAS_PAN = 'board-canvas is-panning'
const KEY_ESC = 'Escape'
const LBL_MAX = 40

export function MapStage(props: MapStageProps): ReactElement {
  const [editRel, setEditRel] = useState<RelLine | null>(null)
  return (
    <>
      <div
        ref={props.canvasRef}
        className={props.panning ? CLS_CANVAS_PAN : CLS_CANVAS}
        onPointerDown={props.onCanvasDown}
        onClick={() => {
          setEditRel(null)
          props.onCanvasClick()
        }}
        onWheel={props.onWheel}
      >
        {props.dock}
        <WorldHost props={props} editRel={editRel} onPickRel={setEditRel} />
        {props.layout.items.length === 0 ? <EmptyMap onNewTopic={props.onNewTopic} /> : null}
        {props.marquee ? <MarqueeBox box={props.marquee} /> : null}
      </div>
      <ZoomControls scale={props.viewport.scale} onZoomStep={props.onZoomStep} onFit={props.onFit} />
    </>
  )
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
    transform: `translate(${String(viewport.x)}${PX}, ${String(viewport.y)}${PX}) scale(${String(viewport.scale)})`,
    transition: props.panAnimMs > 0 ? `transform ${String(props.panAnimMs)}ms var(--ease-out)` : TRANS_NONE,
  }
  return (
    <div ref={props.worldRef} className="board-world" role="tree" aria-label={props.title} aria-multiselectable="true" style={style}>
      <FrameLayer frames={layout.frames} />
      <EdgeLayer treeEdges={layout.edges} relEdges={props.relEdges} guides={props.guides} wire={props.wire} onDropRel={props.onDropRel} onPickRel={onPickRel} />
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
          liveBox={props.liveBox?.id === spot.id ? props.liveBox.box : null}
          resizing={props.liveBox?.id === spot.id && props.liveBox.resizing}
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

function EdgeLayer({
  treeEdges,
  relEdges,
  guides,
  wire,
  onDropRel,
  onPickRel,
}: {
  readonly treeEdges: readonly TreeEdge[]
  readonly relEdges: readonly RelLine[]
  readonly guides: readonly GuideLine[]
  readonly wire: WireLine | null
  readonly onDropRel: (edgeId: string) => void
  readonly onPickRel: (rel: RelLine) => void
}): ReactElement {
  return (
    <svg className="board-links" aria-hidden="true">
      <defs>
        <marker id="rel-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 1 1.5 L 6.5 4 L 1 6.5" fill="none" stroke="context-stroke" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>
      {treeEdges.map((edge) => <TreeInk key={edge.id} edge={edge} />)}
      {relEdges.map((rel) => (
        <g key={rel.id}>
          <path className="board-rel-path" d={rel.d} stroke={rel.stroke} markerEnd="url(#rel-arrow)" />
          <path className="board-rel-hit" d={rel.d} onClick={(ev) => {
            ev.stopPropagation()
            if (ev.altKey) { onDropRel(rel.id) } else { onPickRel(rel) }
          }} />
        </g>
      ))}
      <GuideLines guides={guides} />
      {wire ? (
        <g>
          <path className="board-wire-line" d={wire.d} />
          <circle cx={wire.end.x} cy={wire.end.y} r={WIRE_DOT_R} fill="var(--accent)" />
        </g>
      ) : null}
    </svg>
  )
}

function GuideLines({ guides }: { readonly guides: readonly GuideLine[] }): ReactElement {
  return (
    <>
      {guides.map((g, idx) => (
        <line
          key={`${g.axis}-${String(idx)}`}
          className="board-guide-line"
          data-kind={g.kind}
          x1={g.axis === GUIDE_AXIS.X ? g.pos : g.from}
          y1={g.axis === GUIDE_AXIS.Y ? g.pos : g.from}
          x2={g.axis === GUIDE_AXIS.X ? g.pos : g.to}
          y2={g.axis === GUIDE_AXIS.Y ? g.pos : g.to}
        />
      ))}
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
          className="board-rel-lbl"
          data-content=""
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

function TreeInk({ edge }: { readonly edge: TreeEdge }): ReactElement {
  const maskId = `ink-${edge.id}`
  return (
    <g style={{ color: edge.tint }}>
      <mask id={maskId} maskUnits="userSpaceOnUse" x={edge.maskBox.x} y={edge.maskBox.y} width={edge.maskBox.w} height={edge.maskBox.h}>
        <path data-edge={edge.toId} d={edge.d} pathLength={100} fill="none" stroke="white" strokeWidth={6} strokeLinecap="round" />
      </mask>
      <path d={edge.ink} fill="currentColor" mask={`url(#${maskId})`} />
    </g>
  )
}

function MarqueeBox({ box }: { readonly box: NodeBox }): ReactElement {
  return <i className="board-marquee" style={{ left: `${String(box.x)}${PX}`, top: `${String(box.y)}${PX}`, width: `${String(box.w)}${PX}`, height: `${String(box.h)}${PX}` }} />
}

function EmptyMap({ onNewTopic }: { readonly onNewTopic: () => void }): ReactElement {
  return <div className="board-empty"><button type="button" aria-label="New topic" onClick={onNewTopic}><Plus size={EMPTY_ICON} /></button></div>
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
