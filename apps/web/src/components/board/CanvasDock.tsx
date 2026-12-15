import type { CSSProperties, ReactElement } from 'react'
import {
  Circle,
  Diamond,
  Eraser,
  Highlighter,
  MousePointer2,
  PenTool,
  Square,
  Type,
  Undo2,
} from 'lucide-react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { NodeShape } from '@easy-rss/shared'
import { DRAW_MODE, INK_COLORS } from '@/domain/ink'
import type { DrawMode } from '@/domain/ink'

export interface CanvasDockProps {
  readonly mode: DrawMode
  readonly color: string
  readonly onMode: (mode: DrawMode) => void
  readonly onColor: (color: string) => void
  readonly onAddShape: (shape: NodeShape) => void
  readonly onUndoInk: () => void
}

interface SwatchStyle extends CSSProperties {
  readonly '--c'?: string
}

const ICON_SZ = 15
const STROKE = 1.75

// 极简悬浮画布/手绘工具条：支持流程图形状、压感钢笔/荧光笔/橡皮擦与色点（零说明文字）
export function CanvasDock(props: CanvasDockProps): ReactElement {
  return (
    <div className="canvas-dock" role="toolbar" aria-label="Canvas tools">
      <ShapeBtns mode={props.mode} onMode={props.onMode} onAddShape={props.onAddShape} />
      <i className="dock-sep" aria-hidden="true" />
      <PenBtns mode={props.mode} onMode={props.onMode} onUndoInk={props.onUndoInk} />
      <i className="dock-sep" aria-hidden="true" />
      <ColorSwatches color={props.color} onColor={props.onColor} />
    </div>
  )
}

function ShapeBtns({
  mode,
  onMode,
  onAddShape,
}: {
  readonly mode: DrawMode
  readonly onMode: (mode: DrawMode) => void
  readonly onAddShape: (shape: NodeShape) => void
}): ReactElement {
  return (
    <>
      <button type="button" className="dock-btn" aria-label="Select" aria-pressed={mode === DRAW_MODE.SELECT} onClick={() => { onMode(DRAW_MODE.SELECT) }}>
        <MousePointer2 size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Add card" onClick={() => { onAddShape(NODE_SHAPE.CARD) }}>
        <Square size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Add pill" onClick={() => { onAddShape(NODE_SHAPE.PILL) }}>
        <Circle size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Add diamond" onClick={() => { onAddShape(NODE_SHAPE.DIAMOND) }}>
        <Diamond size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Add text" onClick={() => { onAddShape(NODE_SHAPE.TEXT) }}>
        <Type size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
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
      <button type="button" className="dock-btn" aria-label="Pen" aria-pressed={mode === DRAW_MODE.PEN} onClick={() => { onMode(mode === DRAW_MODE.PEN ? DRAW_MODE.SELECT : DRAW_MODE.PEN) }}>
        <PenTool size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Highlighter" aria-pressed={mode === DRAW_MODE.MARKER} onClick={() => { onMode(mode === DRAW_MODE.MARKER ? DRAW_MODE.SELECT : DRAW_MODE.MARKER) }}>
        <Highlighter size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Eraser" aria-pressed={mode === DRAW_MODE.ERASER} onClick={() => { onMode(mode === DRAW_MODE.ERASER ? DRAW_MODE.SELECT : DRAW_MODE.ERASER) }}>
        <Eraser size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button type="button" className="dock-btn" aria-label="Undo ink" onClick={onUndoInk}>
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
