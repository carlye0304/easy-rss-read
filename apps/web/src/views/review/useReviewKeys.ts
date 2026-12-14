import { useEffect } from 'react'
import type { SrsGrade } from '@easy-rss/shared'
import { gradeForKey } from '@/domain/review'

const KEY_DOWN = 'keydown'
const SPACE_KEY = ' '
const SPEAK_KEY = 'p'
const SOURCE_KEY = 'o'
const EDIT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

export interface ReviewKeyOpts {
  readonly active: boolean
  readonly hasCard: boolean
  readonly flipped: boolean
  readonly locked: boolean
  readonly onSpace: () => void
  readonly onGrade: (grade: SrsGrade) => void
  readonly onSpeak: () => void
  readonly onOrigin: () => void
}

export function useReviewKeys(opts: ReviewKeyOpts): void {
  useEffect(() => {
    if (!opts.active || !opts.hasCard) {
      return undefined
    }
    function onKey(ev: KeyboardEvent): void {
      if (_shouldSkipKey(ev) || opts.locked) {
        return
      }
      if (_runAction(ev, opts)) {
        ev.preventDefault()
      }
    }
    window.addEventListener(KEY_DOWN, onKey)
    return () => {
      window.removeEventListener(KEY_DOWN, onKey)
    }
  }, [opts])
}

function _shouldSkipKey(ev: KeyboardEvent): boolean {
  if (ev.defaultPrevented || ev.isComposing || ev.repeat) {
    return true
  }
  if (ev.metaKey || ev.ctrlKey || ev.altKey) {
    return true
  }
  const el = ev.target
  return el instanceof HTMLElement && (el.isContentEditable || EDIT_TAGS.has(el.tagName))
}

function _runAction(ev: KeyboardEvent, opts: ReviewKeyOpts): boolean {
  if (ev.key === SPACE_KEY) {
    opts.onSpace()
    return true
  }
  const grade = gradeForKey(ev.key)
  if (grade && opts.flipped) {
    opts.onGrade(grade)
    return true
  }
  const low = ev.key.toLowerCase()
  if (low === SPEAK_KEY) {
    opts.onSpeak()
    return true
  }
  if (low === SOURCE_KEY) {
    opts.onOrigin()
    return true
  }
  return false
}
