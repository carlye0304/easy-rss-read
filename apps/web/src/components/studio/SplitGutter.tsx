import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent, ReactElement, RefObject } from 'react'
import { GripGlyph } from '@/components/chrome/Glyphs'
import { SPLIT_DEF, SPLIT_MAX, SPLIT_MIN, clampSplit, stepSplit } from '@/domain/studio/split'

export interface SplitGutterProps {
  readonly split: number
  readonly flipped?: boolean
  readonly stageRef: RefObject<HTMLDivElement | null>
  readonly onChange: (next: number, animated: boolean) => void
}

interface GutterBind {
  readonly onDown: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onStop: () => void
}

const HUNDRED = 100
const KEY_LEFT = 'ArrowLeft'
const KEY_RIGHT = 'ArrowRight'
const KEY_HOME = 'Home'

// 28%–72% 可拖拉分屏中缝：靠近中点自动吸附，双击以 280ms 缓动复位 50/50
export function SplitGutter({ split, flipped = false, stageRef, onChange }: SplitGutterProps): ReactElement {
  const drag = useGutterDrag(stageRef, flipped, onChange)
  return (
    <div
      className="split-gutter"
      role="separator"
      tabIndex={0}
      aria-label="Reading width"
      aria-orientation="vertical"
      aria-valuemin={SPLIT_MIN}
      aria-valuemax={SPLIT_MAX}
      aria-valuenow={Math.round(split)}
      onPointerDown={drag.onDown}
      onPointerMove={drag.onMove}
      onPointerUp={drag.onStop}
      onPointerCancel={drag.onStop}
      onDoubleClick={() => { onChange(SPLIT_DEF, true) }}
      onKeyDown={(ev) => { _onKey(ev, split, onChange) }}
    >
      <i className="gutter-handle" aria-hidden="true">
        <GripGlyph />
      </i>
    </div>
  )
}

function useGutterDrag(
  stageRef: RefObject<HTMLDivElement | null>,
  flipped: boolean,
  onChange: (next: number, animated: boolean) => void,
): GutterBind {
  const draggingRef = useRef(false)
  const onDown = (ev: PointerEvent<HTMLDivElement>): void => {
    draggingRef.current = true
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      // 合成事件缺少活动指针时静默跳过
    }
  }
  const onMove = (ev: PointerEvent<HTMLDivElement>): void => {
    const rect = draggingRef.current ? stageRef.current?.getBoundingClientRect() : null
    if (!rect || rect.width <= 0) {
      return
    }
    const offset = flipped ? rect.right - ev.clientX : ev.clientX - rect.left
    const pct = clampSplit((offset / rect.width) * HUNDRED)
    onChange(pct, false)
  }
  const onStop = (): void => {
    draggingRef.current = false
  }
  return { onDown, onMove, onStop }
}

function _onKey(
  ev: KeyboardEvent<HTMLDivElement>,
  split: number,
  onChange: (next: number, animated: boolean) => void,
): void {
  if (ev.key === KEY_HOME) {
    ev.preventDefault()
    onChange(SPLIT_DEF, true)
    return
  }
  if (ev.key === KEY_LEFT || ev.key === KEY_RIGHT) {
    ev.preventDefault()
    const dir = ev.key === KEY_LEFT ? -1 : 1
    onChange(stepSplit(split, dir), false)
  }
}
