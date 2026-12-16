import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'

export const SWIPE_SHOW = 24
export const SWIPE_COMMIT = 56
const SWIPE_DAMP = 0.3
const ANGLE_RATIO = 1.5
const EDGE_GUARD_PX = 20
const MOUSE_PTR = 'mouse'

interface SwipeTrack {
  x: number
  y: number
  id: number
  locked: boolean
}

export interface SentSwipeIn {
  readonly pid: string
  readonly sid: string
  readonly onCard: (sid: string) => void
  readonly onExcerpt: (pid: string, sid: string) => void
}

export interface SentSwipeOut {
  readonly dx: number
  readonly swipedRef: { current: boolean }
  readonly onDown: (ev: PointerEvent<HTMLSpanElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLSpanElement>) => void
  readonly onEnd: () => void
  readonly onCancel: () => void
}

export function useSentSwipe(opts: SentSwipeIn): SentSwipeOut {
  const [dx, setDx] = useState(0)
  const dxRef = useRef(0)
  const startRef = useRef<SwipeTrack | null>(null)
  const swipedRef = useRef(false)

  const onDown = (ev: PointerEvent<HTMLSpanElement>): void => {
    if (ev.pointerType === MOUSE_PTR || ev.clientX < EDGE_GUARD_PX) {
      return
    }
    swipedRef.current = false
    dxRef.current = 0
    startRef.current = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, locked: false }
  }
  const onEnd = (): void => {
    const finalDx = dxRef.current
    startRef.current = null
    dxRef.current = 0
    setDx(0)
    if (finalDx >= SWIPE_COMMIT) {
      opts.onCard(opts.sid)
    } else if (finalDx <= -SWIPE_COMMIT) {
      opts.onExcerpt(opts.pid, opts.sid)
    }
  }
  const onCancel = (): void => {
    startRef.current = null
    dxRef.current = 0
    setDx(0)
  }
  return {
    dx,
    swipedRef,
    onDown,
    onMove: (ev) => { _moveSpan(ev, startRef, swipedRef, dxRef, setDx) },
    onEnd,
    onCancel,
  }
}

function _moveSpan(
  ev: PointerEvent<HTMLSpanElement>,
  startRef: { current: SwipeTrack | null },
  swipedRef: { current: boolean },
  dxRef: { current: number },
  setDx: (dx: number) => void,
): void {
  const start = startRef.current
  if (!start || start.id !== ev.pointerId) {
    return
  }
  const moveX = ev.clientX - start.x
  const moveY = ev.clientY - start.y
  if (!start.locked && Math.abs(moveY) > Math.abs(moveX) * ANGLE_RATIO) {
    startRef.current = null
    dxRef.current = 0
    setDx(0)
    return
  }
  if (!start.locked && Math.abs(moveX) < SWIPE_SHOW) {
    return
  }
  if (!start.locked) {
    start.locked = true
    _captureSpan(ev.currentTarget, ev.pointerId)
  }
  swipedRef.current = true
  const next = _dampOffset(moveX)
  dxRef.current = next
  setDx(next)
}

function _captureSpan(el: HTMLSpanElement, id: number): void {
  try {
    el.setPointerCapture(id)
  } catch {
    // 合成事件缺少活动指针时静默跳过
  }
}

function _dampOffset(raw: number): number {
  const sign = raw >= 0 ? 1 : -1
  const abs = Math.abs(raw)
  if (abs <= SWIPE_COMMIT) {
    return raw
  }
  return sign * (SWIPE_COMMIT + (abs - SWIPE_COMMIT) * SWIPE_DAMP)
}
