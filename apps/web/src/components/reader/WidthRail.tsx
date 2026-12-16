import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { PREFS_BASE } from '@easy-rss/shared'

export interface WidthRailProps {
  readonly width: number
  readonly onCommit: (next: number) => void
}

interface DragState {
  readonly pointerId: number
  readonly startX: number
  readonly startW: number
  readonly sign: number
  lastW: number
}

const SIDE_L = -1
const SIDE_R = 1
const SYM_MUL = 2
const STEP_PX = 10
const PROP_MEASURE = '--measure'
const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'

// 正文左右隐藏拖拽标尺：悬停显细线，直接横向拖动对称调节阅读区宽度，双击复位默认 680px
export function WidthRail({ width, onCommit }: WidthRailProps): ReactElement {
  const [liveW, setLiveW] = useState<number | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit

  _useWidthDrag(dragRef, commitRef, setLiveW)

  const begin = (sign: number, ev: ReactPointerEvent<HTMLDivElement>): void => {
    ev.stopPropagation()
    ev.preventDefault()
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startW: width,
      sign,
      lastW: width,
    }
    setLiveW(width)
  }

  const reset = (): void => {
    document.documentElement.style.setProperty(PROP_MEASURE, `${String(PREFS_BASE.WIDTH_DEF)}px`)
    onCommit(PREFS_BASE.WIDTH_DEF)
  }

  return (
    <>
      <div
        className="width-rail is-left"
        data-drag={liveW !== null || undefined}
        aria-hidden="true"
        onPointerDown={(ev) => { begin(SIDE_L, ev) }}
        onDoubleClick={reset}
      />
      <div
        className="width-rail is-right"
        data-drag={liveW !== null || undefined}
        aria-hidden="true"
        onPointerDown={(ev) => { begin(SIDE_R, ev) }}
        onDoubleClick={reset}
      />
      {liveW !== null ? <span className="width-readout" aria-hidden="true">{`${String(liveW)}px`}</span> : null}
    </>
  )
}

function _useWidthDrag(
  dragRef: { current: DragState | null },
  commitRef: { current: (next: number) => void },
  setLiveW: (v: number | null) => void,
): void {
  useEffect(() => {
    const onMove = (ev: PointerEvent): void => {
      const cur = dragRef.current
      if (!cur || ev.pointerId !== cur.pointerId) {
        return
      }
      const raw = cur.startW + (ev.clientX - cur.startX) * cur.sign * SYM_MUL
      const snapped = _clampWidth(Math.round(raw / STEP_PX) * STEP_PX)
      cur.lastW = snapped
      document.documentElement.style.setProperty(PROP_MEASURE, `${String(snapped)}px`)
      setLiveW(snapped)
    }
    const onEnd = (ev: PointerEvent): void => {
      const cur = dragRef.current
      if (!cur || ev.pointerId !== cur.pointerId) {
        return
      }
      dragRef.current = null
      setLiveW(null)
      if (cur.lastW !== cur.startW) {
        commitRef.current(cur.lastW)
      }
    }
    window.addEventListener(EV_MOVE, onMove)
    window.addEventListener(EV_UP, onEnd)
    window.addEventListener(EV_CANCEL, onEnd)
    return () => {
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onEnd)
      window.removeEventListener(EV_CANCEL, onEnd)
    }
  }, [dragRef, commitRef, setLiveW])
}

function _clampWidth(val: number): number {
  return Math.max(PREFS_BASE.WIDTH_MIN, Math.min(PREFS_BASE.WIDTH_MAX, val))
}
