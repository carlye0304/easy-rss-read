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
  Type,
  Undo2,
  Unlock,
} from 'lucide-react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { NodeShape } from '@easy-rss/shared'
import { DRAW_MODE, INK_COLORS } from '@/domain/ink'
import type { DrawMode } from '@/domain/ink'

export interface CanvasDockProps {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly locked: boolean
  readonly color: string
  readonly onMode: (mode: DrawMode) => void
  readonly onShape: (shape: NodeShape | null) => void
  readonly onLock: () => void
  readonly onColor: (color: string) => void
  readonly onUndoInk: () => void
}

interface SwatchStyle extends CSSProperties {
  readonly '--c'?: string
}

const ICON_SZ = 15
const LOCK_SZ = 13
const STROKE = 1.75

// 极简悬浮画布/手绘工具条：点图形按钮切换工具（在画布拖拽绘制尺寸），支持锁定连续绘制与压感墨迹
export function CanvasDock(props: CanvasDockProps): ReactElement {
  return (
    <div className="canvas-dock" role="toolbar" aria-label="Canvas tools">
      <ShapeBtns
        mode={props.mode}
        shape={props.shape}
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
  )
}

function ShapeBtns({
  mode,
  shape,
  locked,
  onMode,
  onShape,
  onLock,
}: {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly locked: boolean
  readonly onMode: (mode: DrawMode) => void
  readonly onShape: (shape: NodeShape | null) => void
  readonly onLock: () => void
}): ReactElement {
  const pickShape = (next: NodeShape): void => {
    onShape(shape === next ? null : next)
  }
  const selectOn = mode === DRAW_MODE.SELECT && shape === null
  return (
    <>
      <button type="button" className="dock-btn" aria-label="Select" title="Select (V)" aria-pressed={selectOn} onClick={() => { onMode(DRAW_MODE.SELECT) }}>
        <MousePointer2 size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Draw rectangle" title="Rectangle (R)" aria-pressed={shape === NODE_SHAPE.CARD} onClick={() => { pickShape(NODE_SHAPE.CARD) }}>
        <Square size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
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
