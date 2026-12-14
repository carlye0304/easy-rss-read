import { useRef, useState } from 'react'
import type { RailTarget } from '@/components/reader/SentRail'
import { setHoverSid } from '@/store/reader-store'

const RAIL_HIDE_MS = 220
const RAIL_SWITCH_MS = 140

export interface RailState {
  readonly target: RailTarget | null
  readonly onHover: (next: RailTarget | null) => void
  readonly onHold: (hold: boolean) => void
}

export function useRailHover(): RailState {
  const [target, setTarget] = useState<RailTarget | null>(null)
  const curRef = useRef<RailTarget | null>(null)
  const holdRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const _apply = (next: RailTarget | null): void => {
    curRef.current = next
    setTarget(next)
    setHoverSid(next?.sid ?? null)
  }

  const onHover = (next: RailTarget | null): void => {
    if (holdRef.current) {
      return
    }
    clearTimeout(timerRef.current)
    if (!next) {
      timerRef.current = setTimeout(() => {
        if (!holdRef.current) {
          _apply(null)
        }
      }, RAIL_HIDE_MS)
      return
    }
    if (!curRef.current || curRef.current.sid === next.sid) {
      _apply(next)
      return
    }
    timerRef.current = setTimeout(() => {
      if (!holdRef.current) {
        _apply(next)
      }
    }, RAIL_SWITCH_MS)
  }

  const onHold = (hold: boolean): void => {
    holdRef.current = hold
    if (hold) {
      clearTimeout(timerRef.current)
      return
    }
    onHover(null)
  }

  return { target, onHover, onHold }
}
