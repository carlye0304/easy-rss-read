import { useEffect } from 'react'
import { PREFS_BASE, READ_SCOPE } from '@easy-rss/shared'
import type { Para } from '@easy-rss/shared'
import { ROOM } from '@/domain/route'
import type { Room } from '@/domain/route'
import { PANEL, appStore, closePanel, exitFocus, setPrefs, setRoom, toggleFocus, toggleMap } from '@/store/app-store'
import { boardStore, clearSelect } from '@/store/board-store'
import { DRAW_MODE, inkStore, setDrawMode } from '@/store/canvas/ink-store'
import { runSync, setScope, stepArticle, stepFeed } from '@/store/feed-store'
import { activeParas, readerStore, setFocusSid, toggleArtRead, toggleArtStar, toggleBilingual, toggleClean } from '@/store/reader-store'
import { closeLook } from '@/store/study-actions'
import { PILL_MODE, isPillOpen, setPillMode, toggleIsland, tutorStore } from '@/store/tutor-store'
import { speak } from '@/util/speech'
import { runCardKey, runExcerptKey, runLookupKey, runPinKey } from '@/views/reader/readSel'

const KEY_ESC = 'Escape'
const KEY_SLASH = '/'
const KEY_QMARK = '?'
const KEY_K = 'k'
const KEY_ONE = '1'
const KEY_TWO = '2'
const KEY_THREE = '3'
const KEY_UP = 'ArrowUp'
const KEY_DOWN = 'ArrowDown'
const KEY_LBRACK = '['
const KEY_RBRACK = ']'
const KEY_PLUS = '+'
const KEY_EQUAL = '='
const KEY_MINUS = '-'
const KEY_ZERO = '0'
const KEY_R = 'r'
const KEY_F = 'f'
const EVT_KEY = 'keydown'
const SHEET_SEL = '.studio-sheet'

const EDIT_TAGS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

const ROOM_KEYS: Readonly<Record<string, Room>> = Object.freeze({
  [KEY_ONE]: ROOM.SHELF,
  [KEY_TWO]: ROOM.STUDIO,
  [KEY_THREE]: ROOM.REVIEW,
})

const FONT_STEP: Readonly<Record<string, number>> = Object.freeze({
  [KEY_PLUS]: 1,
  [KEY_EQUAL]: 1,
  [KEY_MINUS]: -1,
})

const BRACK_STEP: Readonly<Record<string, number>> = Object.freeze({
  [KEY_LBRACK]: -1,
  [KEY_RBRACK]: 1,
})

const READ_KEYS: Readonly<Record<string, () => void>> = Object.freeze({
  j: () => { stepArticle(1) },
  k: () => { stepArticle(-1) },
  c: () => { void toggleClean() },
  t: () => { toggleBilingual() },
  d: () => { runLookupKey() },
  s: () => { runCardKey(_activeTarget()) },
  m: () => { runExcerptKey(_activeTarget()) },
  p: () => { _runTarget((t) => { speak(t.word ?? t.text) }) },
  '\\': () => { toggleMap() },
})

const SHIFT_KEYS: Readonly<Record<string, () => void>> = Object.freeze({
  '*': () => { void toggleArtStar() },
  U: () => { void toggleArtRead() },
  T: () => { runPinKey(_activeTarget()) },
})

const ALT_KEYS: Readonly<Record<string, () => void>> = Object.freeze({
  [KEY_ONE]: () => { setScope(READ_SCOPE.UNREAD) },
  [KEY_TWO]: () => { setScope(READ_SCOPE.ALL) },
  [KEY_THREE]: () => { setScope(READ_SCOPE.STARRED) },
  [KEY_UP]: () => { stepFeed(-1) },
  [KEY_DOWN]: () => { stepFeed(1) },
})

export function useGlobalKeys(keysOpen: boolean, setKeysOpen: (open: boolean) => void): void {
  useEffect(() => {
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === KEY_ESC && _handleEsc(keysOpen, setKeysOpen)) {
        ev.preventDefault()
        return
      }
      const room = appStore.get().route.room
      if (_isCmdK(ev, room)) {
        ev.preventDefault()
        toggleIsland()
        return
      }
      if (_isEditing(ev.target) || room === ROOM.REVIEW) {
        return
      }
      if (_sysKey(ev, keysOpen, setKeysOpen)) {
        return
      }
      _roomKey(ev, room)
    }
    window.addEventListener(EVT_KEY, onKey)
    return () => {
      window.removeEventListener(EVT_KEY, onKey)
    }
  }, [keysOpen, setKeysOpen])
}

function _roomKey(ev: KeyboardEvent, room: Room): void {
  if (room === ROOM.SHELF && ev.altKey) {
    _runAlt(ev)
    return
  }
  if (room !== ROOM.STUDIO || _focusKey(ev) || _boardBrack(ev)) {
    return
  }
  if (!_inBoardSheet(ev.target)) {
    _handleReadKey(ev)
  }
}

function _focusKey(ev: KeyboardEvent): boolean {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.key.toLowerCase() !== KEY_F) {
    return false
  }
  ev.preventDefault()
  toggleFocus()
  return true
}

function _boardBrack(ev: KeyboardEvent): boolean {
  return boardStore.get().selectedIds.length > 0 && (ev.key === KEY_LBRACK || ev.key === KEY_RBRACK)
}

function _isCmdK(ev: KeyboardEvent, room: Room): boolean {
  return room === ROOM.STUDIO && (ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === KEY_K
}

function _isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  return EDIT_TAGS.has(target.tagName) || target.isContentEditable
}

function _inBoardSheet(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest(SHEET_SEL))
}

function _handleEsc(keysOpen: boolean, setKeysOpen: (open: boolean) => void): boolean {
  const ink = inkStore.get()
  const board = boardStore.get()
  const steps: readonly (readonly [boolean, () => void])[] = [
    [keysOpen, () => setKeysOpen(false)],
    [appStore.get().panel !== PANEL.NONE, closePanel],
    [isPillOpen(tutorStore.get().pillMode), () => setPillMode(PILL_MODE.ORB)],
    [Boolean(readerStore.get().look), closeLook],
    [ink.shape !== null || ink.mode !== DRAW_MODE.SELECT, () => setDrawMode(DRAW_MODE.SELECT)],
    [board.selectedIds.length > 0 || board.multi, clearSelect],
    [appStore.get().focusMode, exitFocus],
  ]
  const hit = steps.find(([cond]) => cond)
  if (!hit) {
    return false
  }
  hit[1]()
  return true
}

function _sysKey(ev: KeyboardEvent, keysOpen: boolean, setKeysOpen: (open: boolean) => void): boolean {
  const mod = ev.metaKey || ev.ctrlKey
  if (ev.key === KEY_QMARK && !mod) {
    ev.preventDefault()
    setKeysOpen(!keysOpen)
    return true
  }
  if (!mod && !ev.altKey && ev.key.toLowerCase() === KEY_R && !_inBoardSheet(ev.target)) {
    ev.preventDefault()
    void runSync()
    return true
  }
  if (!mod) {
    return false
  }
  return _modKey(ev, keysOpen, setKeysOpen)
}

function _modKey(ev: KeyboardEvent, keysOpen: boolean, setKeysOpen: (open: boolean) => void): boolean {
  if (ev.key === KEY_SLASH) {
    ev.preventDefault()
    setKeysOpen(!keysOpen)
    return true
  }
  if (ev.ctrlKey && !ev.metaKey && _switchRoomKey(ev.key)) {
    ev.preventDefault()
    return true
  }
  return _fontKey(ev)
}

function _switchRoomKey(key: string): boolean {
  const room = ROOM_KEYS[key]
  if (!room) {
    return false
  }
  setRoom(room)
  return true
}

function _fontKey(ev: KeyboardEvent): boolean {
  if (ev.key === KEY_ZERO) {
    ev.preventDefault()
    setPrefs({ fontSize: PREFS_BASE.FONT_SIZE })
    return true
  }
  const step = FONT_STEP[ev.key]
  if (!step) {
    return false
  }
  ev.preventDefault()
  const next = appStore.get().prefs.fontSize + step
  setPrefs({ fontSize: Math.min(PREFS_BASE.FONT_MAX, Math.max(PREFS_BASE.FONT_MIN, next)) })
  return true
}

function _handleReadKey(ev: KeyboardEvent): void {
  if (ev.altKey || ev.metaKey || ev.ctrlKey) {
    return
  }
  if (ev.shiftKey) {
    SHIFT_KEYS[ev.key]?.()
    return
  }
  const step = BRACK_STEP[ev.key]
  if (step) {
    _stepSent(step)
    return
  }
  const run = READ_KEYS[ev.key.toLowerCase()]
  if (run) {
    ev.preventDefault()
    run()
  }
}

function _runAlt(ev: KeyboardEvent): void {
  const run = ALT_KEYS[ev.key]
  if (run) {
    ev.preventDefault()
    run()
  }
}

interface ActiveSent {
  readonly pid: string
  readonly sid: string
  readonly text: string
  readonly word?: string
}

function _activeTarget(): ActiveSent | null {
  const snap = readerStore.get()
  if (snap.look) {
    return { pid: snap.look.pid, sid: snap.look.sid, text: snap.look.sentence, word: snap.look.word }
  }
  const sid = snap.hoverSid ?? snap.focusSid
  return sid && snap.detail ? _findSent(activeParas(snap.detail), sid) : null
}

function _runTarget(fn: (target: ActiveSent) => void): void {
  const hit = _activeTarget()
  if (hit) {
    fn(hit)
  }
}

function _findSent(paras: readonly Para[], sid: string): ActiveSent | null {
  for (const para of paras) {
    const hit = para.sents.find((sent) => sent.sid === sid)
    if (hit) {
      return { pid: para.pid, sid: hit.sid, text: hit.text }
    }
  }
  return null
}

function _stepSent(delta: number): void {
  const snap = readerStore.get()
  const all = snap.detail ? activeParas(snap.detail).flatMap((para) => para.sents) : []
  if (all.length === 0) {
    return
  }
  const idx = all.findIndex((sent) => sent.sid === (snap.focusSid ?? snap.hoverSid))
  const picked = all[idx < 0 ? 0 : Math.min(all.length - 1, Math.max(0, idx + delta))]
  if (picked) {
    setFocusSid(picked.sid)
  }
}
