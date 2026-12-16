import { useEffect } from 'react'
import type { SrsGrade } from '@easy-rss/shared'
import { gradeForKey } from '@/domain/review'

const EVT_KEY = 'keydown'
const KEY_ESC = 'Escape'
const KEY_SPACE = ' '
const KEY_UNDO = 'z'
const EDIT_TAGS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

export interface ReviewKeyOpts {
  readonly active: boolean
  readonly hasCard: boolean
  readonly revealed: boolean
  readonly peekOpen: boolean
  readonly canUndo: boolean
  readonly onReveal: () => void
  readonly onGrade: (grade: SrsGrade) => void
  readonly onUndo: () => void
  readonly onClosePeek: () => void
  readonly onCloseReview: () => void
}

export function useReviewKeys(opts: ReviewKeyOpts): void {
  useEffect(() => {
    if (!opts.active) {
      return undefined
    }
    const onKey = (ev: KeyboardEvent): void => {
      _dispatchKey(ev, opts)
    }
    window.addEventListener(EVT_KEY, onKey, true)
    return () => {
      window.removeEventListener(EVT_KEY, onKey, true)
    }
  }, [opts])
}

function _dispatchKey(ev: KeyboardEvent, opts: ReviewKeyOpts): void {
  if (ev.defaultPrevented || ev.isComposing) {
    return
  }
  if (ev.key === KEY_ESC) {
    ev.preventDefault()
    ev.stopPropagation()
    _onEscape(opts)
    return
  }
  if (ev.repeat || _isEditing(ev.target)) {
    return
  }
  if (_handleUndo(ev, opts)) {
    return
  }
  _handleCardKey(ev, opts)
}

function _handleUndo(ev: KeyboardEvent, opts: ReviewKeyOpts): boolean {
  if (!_isUndoKey(ev)) {
    return false
  }
  ev.preventDefault()
  if (opts.canUndo) {
    opts.onUndo()
  }
  return true
}

function _handleCardKey(ev: KeyboardEvent, opts: ReviewKeyOpts): void {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || !opts.hasCard) {
    return
  }
  if (_runCardKey(ev.key, opts)) {
    ev.preventDefault()
  }
}

function _onEscape(opts: ReviewKeyOpts): void {
  if (opts.peekOpen) {
    opts.onClosePeek()
    return
  }
  opts.onCloseReview()
}

function _isEditing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || EDIT_TAGS.has(target.tagName))
}

function _isUndoKey(ev: KeyboardEvent): boolean {
  return (ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === KEY_UNDO
}

function _runCardKey(key: string, opts: ReviewKeyOpts): boolean {
  if (key === KEY_SPACE) {
    opts.onReveal()
    return true
  }
  const grade = gradeForKey(key)
  if (grade && opts.revealed) {
    opts.onGrade(grade)
    return true
  }
  return false
}
