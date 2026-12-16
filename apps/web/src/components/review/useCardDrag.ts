import { useRef, useState } from 'react'
import type { PointerEvent, RefObject } from 'react'
import type { SrsGrade } from '@easy-rss/shared'
import { DRAG_DEAD_PX, evalDrag } from '@/domain/review'
import type { DragPose } from '@/domain/review'

const BTN_SEL = 'button'
const RATIO_GUARD = 1.2

interface TrackState {
  pointerId: number
  startX: number
  startY: number
  moved: boolean
  canceled: boolean
}

export interface CardDragOpts {
  readonly revealed: boolean
  readonly onReveal: () => void
  readonly onGrade: (grade: SrsGrade) => void
}

export interface CardDrag {
  readonly pose: DragPose | null
  readonly onDown: (ev: PointerEvent<HTMLElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLElement>) => void
  readonly onEnd: () => void
  readonly onCancel: () => void
  readonly onClick: () => void
}

export function useCardDrag(opts: CardDragOpts): CardDrag {
  const [pose, setPose] = useState<DragPose | null>(null)
  const trackRef = useRef<TrackState | null>(null)
  const suppressRef = useRef(false)

  return {
    pose,
    onDown: (ev) => {
      trackRef.current = _initTrack(ev)
    },
    onMove: (ev) => {
      _moveTrack(ev, trackRef, opts.revealed, setPose)
    },
    onEnd: () => {
      _finishTrack(trackRef, suppressRef, pose, setPose, opts)
    },
    onCancel: () => {
      trackRef.current = null
      setPose(null)
    },
    onClick: () => {
      if (suppressRef.current) {
        suppressRef.current = false
        return
      }
      if (!opts.revealed) {
        opts.onReveal()
      }
    },
  }
}

function _initTrack(ev: PointerEvent<HTMLElement>): TrackState | null {
  if (ev.button !== 0) {
    return null
  }
  if (ev.target instanceof Element && ev.target.closest(BTN_SEL)) {
    return null
  }
  return {
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    moved: false,
    canceled: false,
  }
}

function _moveTrack(
  ev: PointerEvent<HTMLElement>,
  trackRef: RefObject<TrackState | null>,
  revealed: boolean,
  setPose: (next: DragPose | null) => void,
): void {
  const cur = trackRef.current
  if (!cur || cur.pointerId !== ev.pointerId || cur.canceled) {
    return
  }
  const dx = ev.clientX - cur.startX
  const dy = ev.clientY - cur.startY
  if (!cur.moved) {
    if (!_lockAxis(cur, dx, dy)) {
      return
    }
    ev.currentTarget.setPointerCapture(ev.pointerId)
  }
  if (revealed) {
    setPose(evalDrag(dx, dy))
  }
}

function _finishTrack(
  trackRef: RefObject<TrackState | null>,
  suppressRef: RefObject<boolean>,
  pose: DragPose | null,
  setPose: (next: DragPose | null) => void,
  opts: CardDragOpts,
): void {
  const cur = trackRef.current
  trackRef.current = null
  setPose(null)
  if (!cur?.moved && !cur?.canceled) {
    return
  }
  suppressRef.current = true
  if (cur.moved && opts.revealed && pose?.commit) {
    opts.onGrade(pose.grade)
  }
}

function _lockAxis(track: TrackState, dx: number, dy: number): boolean {
  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  if (absX < DRAG_DEAD_PX && absY < DRAG_DEAD_PX) {
    return false
  }
  if (absY > absX * RATIO_GUARD) {
    track.canceled = true
    return false
  }
  track.moved = true
  return true
}
