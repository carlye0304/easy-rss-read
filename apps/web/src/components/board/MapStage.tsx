import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  RefObject,
  WheelEvent,
} from 'react'
import { Minus, Plus } from 'lucide-react'
import { MindCard } from '@/components/board/MindCard'
import type { NodeActions, NodeVisual } from '@/components/board/MindCard'
import type { NodeBox } from '@/domain/board'
import type { FrameRect, MapLayout, TreeEdge } from '@/domain/tree/layout'
import { scaleLabel } from '@/domain/tree/viewport'
import type { RelLine, Viewport, WireLine } from '@/domain/tree/viewport'

export interface MapStageProps {
  readonly title: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly layout: MapLayout
  readonly relEdges: readonly RelLine[]
  readonly wire: WireLine | null
  readonly marquee: NodeBox | null
  readonly viewport: Viewport
  readonly panAnimMs: number
  readonly panning: boolean
  readonly visualOf: (nodeId: string) => NodeVisual
  readonly actions: NodeActions
  readonly onCanvasDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onCanvasClick: () => void
  readonly onWheel: (ev: WheelEvent<HTMLDivElement>) => void
  readonly onZoomStep: (zoomIn: boolean) => void
  readonly onFit: () => void
  readonly onDropRel: (edgeId: string) => void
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

export function MapStage(props: MapStageProps): ReactElement {
  const { layout, viewport } = props
  const worldStyle: CSSProperties = {
    transform: `translate(${String(viewport.x)}${PX}, ${String(viewport.y)}${PX}) scale(${String(viewport.scale)})`,
    transition: props.panAnimMs > 0
      ? `transform ${String(props.panAnimMs)}ms var(--ease-out)`
      : TRANS_NONE,
  }

  return (
    <>
      <div
        ref={props.canvasRef}
        className={props.panning ? CLS_CANVAS_PAN : CLS_CANVAS}
        onPointerDown={props.onCanvasDown}
        onClick={props.onCanvasClick}
        onWheel={props.onWheel}
      >
        <div
          ref={props.worldRef}
          className="board-world"
          role="tree"
          aria-label={props.title}
          aria-multiselectable="true"
          style={worldStyle}
        >
          <FrameLayer frames={layout.frames} />
          <EdgeLayer
            treeEdges={layout.edges}
            relEdges={props.relEdges}
            wire={props.wire}
            onDropRel={props.onDropRel}
          />
          {layout.items.map((spot) => (
            <MindCard
              key={spot.id}
              spot={spot}
              state={props.visualOf(spot.id)}
              actions={props.actions}
            />
          ))}
        </div>
        {layout.items.length === 0 ? <EmptyMap onNewTopic={props.onNewTopic} /> : null}
        {props.marquee ? <MarqueeBox box={props.marquee} /> : null}
      </div>
      <ZoomControls scale={viewport.scale} onZoomStep={props.onZoomStep} onFit={props.onFit} />
    </>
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

interface EdgeLayerProps {
  readonly treeEdges: readonly TreeEdge[]
  readonly relEdges: readonly RelLine[]
  readonly wire: WireLine | null
  readonly onDropRel: (edgeId: string) => void
}

function EdgeLayer({ treeEdges, relEdges, wire, onDropRel }: EdgeLayerProps): ReactElement {
  return (
    <svg className="board-links" aria-hidden="true">
      <defs>
        {relEdges.map((rel) =>
          rel.gradId ? (
            <linearGradient
              key={rel.gradId}
              id={rel.gradId}
              gradientUnits="userSpaceOnUse"
              x1={rel.start.x}
              y1={rel.start.y}
              x2={rel.end.x}
              y2={rel.end.y}
            >
              <stop offset="0%" stopColor={rel.fromInk} />
              <stop offset="100%" stopColor={rel.toInk} />
            </linearGradient>
          ) : null,
        )}
      </defs>
      {treeEdges.map((edge) => (
        <TreeInk key={edge.id} edge={edge} />
      ))}
      {relEdges.map((rel) => (
        <g key={rel.id}>
          <path className="board-rel-path" d={rel.d} stroke={rel.stroke} />
          <path
            className="board-rel-hit"
            d={rel.d}
            onClick={(ev) => {
              ev.stopPropagation()
              onDropRel(rel.id)
            }}
          />
        </g>
      ))}
      {wire ? (
        <g>
          <path className="board-wire-line" d={wire.d} />
          <circle cx={wire.end.x} cy={wire.end.y} r={WIRE_DOT_R} fill="var(--accent)" />
        </g>
      ) : null}
    </svg>
  )
}

function TreeInk({ edge }: { readonly edge: TreeEdge }): ReactElement {
  const maskId = `ink-${edge.id}`
  return (
    <g style={{ color: edge.tint }}>
      <mask
        id={maskId}
        maskUnits="userSpaceOnUse"
        x={edge.maskBox.x}
        y={edge.maskBox.y}
        width={edge.maskBox.w}
        height={edge.maskBox.h}
      >
        <path
          data-edge={edge.toId}
          d={edge.d}
          pathLength={100}
          fill="none"
          stroke="white"
          strokeWidth={6}
          strokeLinecap="round"
        />
      </mask>
      <path d={edge.ink} fill="currentColor" mask={`url(#${maskId})`} />
    </g>
  )
}

function MarqueeBox({ box }: { readonly box: NodeBox }): ReactElement {
  return (
    <i
      className="board-marquee"
      style={{
        left: `${String(box.x)}${PX}`,
        top: `${String(box.y)}${PX}`,
        width: `${String(box.w)}${PX}`,
        height: `${String(box.h)}${PX}`,
      }}
    />
  )
}

function EmptyMap({ onNewTopic }: { readonly onNewTopic: () => void }): ReactElement {
  return (
    <div className="board-empty">
      <button type="button" aria-label="New topic" onClick={onNewTopic}>
        <Plus size={EMPTY_ICON} />
      </button>
    </div>
  )
}

interface ZoomProps {
  readonly scale: number
  readonly onZoomStep: (zoomIn: boolean) => void
  readonly onFit: () => void
}

function ZoomControls({ scale, onZoomStep, onFit }: ZoomProps): ReactElement {
  return (
    <div className="board-zoom">
      <button type="button" aria-label="Zoom out" onClick={() => onZoomStep(false)}>
        <Minus size={ZOOM_ICON} />
      </button>
      <button type="button" aria-label="Fit tree" onClick={onFit}>
        {scaleLabel(scale)}
      </button>
      <button type="button" aria-label="Zoom in" onClick={() => onZoomStep(true)}>
        <Plus size={ZOOM_ICON} />
      </button>
    </div>
  )
}
