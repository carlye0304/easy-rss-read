import type { CSSProperties, ReactElement } from 'react'
import {
  Circle,
  Diamond,
  Eraser,
  Highlighter,
  Lock,
  MousePointer2,
  PenTool,
  Square,
  Squircle,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { NodeShape } from '@easy-rss/shared'
import {
  CORNER_KIND,
  DRAW_MODE,
  ERASER_SIZES,
  INK_COLORS,
  MARKER_WIDTHS,
  PEN_WIDTHS,
} from '@/domain/ink'
import type { CornerKind, DrawMode } from '@/domain/ink'

export interface CanvasDockProps {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly corner: CornerKind
  readonly locked: boolean
  readonly color: string
  readonly penW: number
  readonly markerW: number
  readonly eraserR: number
  readonly onMode: (mode: DrawMode) => void
  readonly onShape: (shape: NodeShape | null) => void
  readonly onCorner: (corner: CornerKind) => void
  readonly onLock: () => void
  readonly onColor: (color: string) => void
  readonly onPenW: (w: number) => void
  readonly onMarkerW: (w: number) => void
  readonly onEraserR: (r: number) => void
  readonly onUndoInk: () => void
}

interface SwatchStyle extends CSSProperties {
  readonly '--c'?: string
}

interface SizeDotStyle extends CSSProperties {
  readonly '--sz'?: string
}

const ICON_SZ = 15
const LOCK_SZ = 13
const STROKE = 1.75
const PEN_DOTS: readonly number[] = Object.freeze([5, 8, 12])
const ERASER_DOTS: readonly number[] = Object.freeze([8, 13, 18])
const SUB_MODES: ReadonlySet<DrawMode> = new Set([DRAW_MODE.PEN, DRAW_MODE.MARKER, DRAW_MODE.ERASER])
const LBL_MARKER = 'Highlighter width'
const LBL_PEN = 'Pen width'
const CLS_RING = 'dock-size-ring'
const CLS_DOT = 'dock-size-dot'
const PX = 'px'

// 极简悬浮画布/手绘工具条：支持默认连续绘制、圆角/方角切换、笔刷粗细与橡皮擦大小即时选择
export function CanvasDock(props: CanvasDockProps): ReactElement {
  const isBox = props.shape === NODE_SHAPE.CARD || props.shape === NODE_SHAPE.RECT
  const hasSub = isBox || SUB_MODES.has(props.mode)
  return (
    <div className="canvas-dock-wrap" data-active={props.shape !== null || props.mode !== DRAW_MODE.SELECT || undefined}>
      <div className="canvas-dock" role="toolbar" aria-label="Canvas tools">
        <ShapeBtns
          mode={props.mode}
          shape={props.shape}
          corner={props.corner}
          locked={props.locked}
          onMode={props.onMode}
          onShape={props.onShape}
          onLock={props.onLock}
        />
        <i className="dock-sep" aria-hidden="true" />
        <PenBtns mode={props.mode} onMode={props.onMode} onUndoInk={props.onUndoInk} />
        <i className="dock-sep" aria-hidden="true" />
        <ColorSwatches color={props.color} onColor={props.onColor} />
      </div>
      {hasSub ? <DockSubBar props={props} isBox={isBox} /> : null}
    </div>
  )
}

function DockSubBar({ props, isBox }: { readonly props: CanvasDockProps; readonly isBox: boolean }): ReactElement {
  if (isBox) {
    return (
      <div className="dock-sub" role="toolbar" aria-label="Corner style">
        <button type="button" className="dock-btn" aria-label="Rounded corners" title="圆角" aria-pressed={props.corner === CORNER_KIND.ROUND} onClick={() => { props.onCorner(CORNER_KIND.ROUND) }}>
          <Squircle size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
        </button>
        <button type="button" className="dock-btn" aria-label="Sharp corners" title="方角" aria-pressed={props.corner === CORNER_KIND.SHARP} onClick={() => { props.onCorner(CORNER_KIND.SHARP) }}>
          <Square size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </div>
    )
  }
  if (props.mode === DRAW_MODE.ERASER) {
    return (
      <SizeRow
        label="Eraser size"
        values={ERASER_SIZES}
        dots={ERASER_DOTS}
        active={props.eraserR}
        hollow
        onPick={props.onEraserR}
      />
    )
  }
  const isMarker = props.mode === DRAW_MODE.MARKER
  return (
    <SizeRow
      label={isMarker ? LBL_MARKER : LBL_PEN}
      values={isMarker ? MARKER_WIDTHS : PEN_WIDTHS}
      dots={PEN_DOTS}
      active={isMarker ? props.markerW : props.penW}
      hollow={false}
      onPick={isMarker ? props.onMarkerW : props.onPenW}
    />
  )
}

function SizeRow({
  label,
  values,
  dots,
  active,
  hollow,
  onPick,
}: {
  readonly label: string
  readonly values: readonly number[]
  readonly dots: readonly number[]
  readonly active: number
  readonly hollow: boolean
  readonly onPick: (val: number) => void
}): ReactElement {
  return (
    <div className="dock-sub" role="toolbar" aria-label={label}>
      {values.map((val, idx) => {
        const style: SizeDotStyle = { '--sz': `${String(dots[idx] ?? PEN_DOTS[1])}${PX}` }
        return (
          <button
            key={val}
            type="button"
            className="dock-btn"
            aria-label={`${label} ${String(val)}`}
            aria-pressed={active === val}
            onClick={() => { onPick(val) }}
          >
            <i className={hollow ? CLS_RING : CLS_DOT} style={style} aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}

function ShapeBtns({
  mode,
  shape,
  corner,
  locked,
  onMode,
  onShape,
  onLock,
}: {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly corner: CornerKind
  readonly locked: boolean
  readonly onMode: (mode: DrawMode) => void
  readonly onShape: (shape: NodeShape | null) => void
  readonly onLock: () => void
}): ReactElement {
  const isBox = shape === NODE_SHAPE.CARD || shape === NODE_SHAPE.RECT
  const boxShape = corner === CORNER_KIND.SHARP ? NODE_SHAPE.RECT : NODE_SHAPE.CARD
  const pickShape = (next: NodeShape): void => {
    onShape(shape === next ? null : next)
  }
  const selectOn = mode === DRAW_MODE.SELECT && shape === null
  return (
    <>
      <button type="button" className="dock-btn" aria-label="Select" title="Select (V)" aria-pressed={selectOn} onClick={() => { onMode(DRAW_MODE.SELECT) }}>
        <MousePointer2 size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Draw rectangle" title="Rectangle (R)" aria-pressed={isBox} onClick={() => { onShape(isBox ? null : boxShape) }}>
        {corner === CORNER_KIND.SHARP
          ? <Square size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
          : <Squircle size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />}
      </button>
      <button type="button" className="dock-btn" aria-label="Draw ellipse" title="Ellipse (O)" aria-pressed={shape === NODE_SHAPE.PILL} onClick={() => { pickShape(NODE_SHAPE.PILL) }}>
        <Circle size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Draw diamond" title="Diamond (D)" aria-pressed={shape === NODE_SHAPE.DIAMOND} onClick={() => { pickShape(NODE_SHAPE.DIAMOND) }}>
        <Diamond size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Draw text" title="Text (T)" aria-pressed={shape === NODE_SHAPE.TEXT} onClick={() => { pickShape(NODE_SHAPE.TEXT) }}>
        <Type size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Lock tool" title="Keep tool active" aria-pressed={locked} onClick={onLock}>
        {locked ? <Lock size={LOCK_SZ} strokeWidth={STROKE} aria-hidden="true" /> : <Unlock size={LOCK_SZ} strokeWidth={STROKE} aria-hidden="true" />}
      </button>
    </>
  )
}

function PenBtns({
  mode,
  onMode,
  onUndoInk,
}: {
  readonly mode: DrawMode
  readonly onMode: (mode: DrawMode) => void
  readonly onUndoInk: () => void
}): ReactElement {
  return (
    <>
      <button type="button" className="dock-btn" aria-label="Pen" title="Pen (P)" aria-pressed={mode === DRAW_MODE.PEN} onClick={() => { onMode(mode === DRAW_MODE.PEN ? DRAW_MODE.SELECT : DRAW_MODE.PEN) }}>
        <PenTool size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Highlighter" title="Highlighter (H)" aria-pressed={mode === DRAW_MODE.MARKER} onClick={() => { onMode(mode === DRAW_MODE.MARKER ? DRAW_MODE.SELECT : DRAW_MODE.MARKER) }}>
        <Highlighter size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Eraser" title="Eraser (E)" aria-pressed={mode === DRAW_MODE.ERASER} onClick={() => { onMode(mode === DRAW_MODE.ERASER ? DRAW_MODE.SELECT : DRAW_MODE.ERASER) }}>
        <Eraser size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Undo ink" title="Undo ink" onClick={onUndoInk}>
        <Undo2 size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </>
  )
}

function ColorSwatches({
  color,
  onColor,
}: {
  readonly color: string
  readonly onColor: (color: string) => void
}): ReactElement {
  return (
    <div className="dock-swatches">
      {INK_COLORS.map((hex) => {
        const style: SwatchStyle = { '--c': hex }
        return (
          <button key={hex} type="button" className="dock-swatch-btn" aria-label={hex} aria-pressed={color === hex} onClick={() => { onColor(hex) }}>
            <i className="dock-swatch" style={style} aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}
