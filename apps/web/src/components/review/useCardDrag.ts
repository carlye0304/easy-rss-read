import { useRef, useState } from 'react'
import type { MouseEvent, PointerEvent } from 'react'
import type { SrsGrade } from '@easy-rss/shared'
import { DRAG_DEAD_PX, evalDrag } from '@/domain/review'
import type { DragPose } from '@/domain/review'

const BTN_SEL = 'button'
const UP_EVENT = 'pointerup'
const VERT_RATIO = 1.2

interface DragTrack {
  id: number
  startX: number
  startY: number
  moved: boolean
}

export interface CardDragOpts {
  readonly flipped: boolean
  readonly locked: boolean
  readonly onTap: () => void
  readonly onGrade: (grade: SrsGrade) => void
  readonly onDrag: (pose: DragPose | null) => void
}

export interface CardDragBind {
  readonly pose: DragPose | null
  readonly onDown: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onEnd: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onCancel: () => void
  readonly onClick: (ev: MouseEvent<HTMLDivElement>) => void
}

export function useCardDrag(opts: CardDragOpts): CardDragBind {
  const [pose, setPose] = useState<DragPose | null>(null)
  const trackRef = useRef<DragTrack | null>(null)
  const skipRef = useRef(false)
  const _syncPose = (next: DragPose | null): void => {
    setPose(next)
    opts.onDrag(next)
  }

  return {
    pose,
    onDown: (ev) => {
      skipRef.current = false
      trackRef.current = _beginTrack(ev, opts.locked)
    },
    onMove: (ev) => {
      const next = _moveCard(trackRef, skipRef, ev, opts.flipped, opts.locked)
      if (next) {
        _syncPose(next)
      }
    },
    onEnd: (ev) => {
      const end = _endTrack(trackRef, ev)
      if (!end) {
        return
      }
      skipRef.current = true
      _syncPose(null)
      if (opts.flipped && ev.type === UP_EVENT && end.commit && !opts.locked) {
        opts.onGrade(end.grade)
      }
    },
    onCancel: () => {
      trackRef.current = null
      _syncPose(null)
    },
    onClick: (ev) => {
      if (skipRef.current) {
        skipRef.current = false
        return
      }
      if (!opts.locked && !_isBtn(ev.target)) {
        opts.onTap()
      }
    },
  }
}

function _beginTrack(ev: PointerEvent<HTMLDivElement>, locked: boolean): DragTrack | null {
  if (locked || !ev.isPrimary || ev.button !== 0 || _isBtn(ev.target)) {
    return null
  }
  return { id: ev.pointerId, startX: ev.clientX, startY: ev.clientY, moved: false }
}

function _moveCard(
  trackRef: { current: DragTrack | null },
  skipRef: { current: boolean },
  ev: PointerEvent<HTMLDivElement>,
  flipped: boolean,
  locked: boolean,
): DragPose | null {
  const track = trackRef.current
  if (!track || track.id !== ev.pointerId || locked) {
    return null
  }
  if (Math.hypot(ev.clientX - track.startX, ev.clientY - track.startY) >= DRAG_DEAD_PX) {
    skipRef.current = true
  }
  return flipped ? _stepTrack(trackRef, ev) : null
}

function _stepTrack(
  trackRef: { current: DragTrack | null },
  ev: PointerEvent<HTMLDivElement>,
): DragPose | null {
  const track = trackRef.current
  if (!track || track.id !== ev.pointerId) {
    return null
  }
  const dx = ev.clientX - track.startX
  const dy = ev.clientY - track.startY
  if (!track.moved) {
    if (Math.abs(dy) > Math.abs(dx) * VERT_RATIO && Math.abs(dy) >= DRAG_DEAD_PX) {
      trackRef.current = null
      return null
    }
    if (Math.abs(dx) < DRAG_DEAD_PX) {
      return null
    }
    track.moved = true
    _capture(ev.currentTarget, ev.pointerId)
  }
  return evalDrag(dx)
}

function _endTrack(
  trackRef: { current: DragTrack | null },
  ev: PointerEvent<HTMLDivElement>,
): DragPose | null {
  const track = trackRef.current
  if (!track || track.id !== ev.pointerId) {
    return null
  }
  trackRef.current = null
  if (!track.moved) {
    return null
  }
  return evalDrag(ev.clientX - track.startX)
}

function _isBtn(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(BTN_SEL))
}

function _capture(el: HTMLDivElement, id: number): void {
  if (el.hasPointerCapture(id)) {
    return
  }
  try {
    el.setPointerCapture(id)
  } catch {
    // 合成指针事件不支持捕获时静默忽略
  }
}
