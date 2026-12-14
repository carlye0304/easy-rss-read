import { useEffect } from 'react'
import { PREFS_BASE, READ_SCOPE, VIEW_MODE } from '@easy-rss/shared'
import type { Para } from '@easy-rss/shared'
import {
  appStore,
  closePanel,
  PANEL,
  setMode,
  setPrefs,
  toggleDock,
  toggleSide,
} from '@/store/app-store'
import { runSync, setScope, stepArticle, stepFeed } from '@/store/feed-store'
import {
  activeParas,
  readerStore,
  setFocusSid,
  toggleArtRead,
  toggleArtStar,
  toggleBilingual,
  toggleClean,
  toggleSentPin,
} from '@/store/reader-store'
import { closeLook, toggleCardAt, toggleExcerptAt } from '@/store/study-actions'
import { speak } from '@/util/speech'

const KEY_ESC = 'Escape'
const KEY_SLASH = '/'
const KEY_QMARK = '?'
const KEY_BSLASH = '\\'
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
const KEY_F = 'f'
const KEY_R = 'r'
const EVT_KEY = 'keydown'

const EDIT_TAGS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

const MODE_KEYS: Readonly<Record<string, typeof VIEW_MODE[keyof typeof VIEW_MODE]>> = Object.freeze({
  [KEY_ONE]: VIEW_MODE.READ,
  [KEY_TWO]: VIEW_MODE.REVIEW,
  [KEY_THREE]: VIEW_MODE.BOARD,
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
  s: () => { _runTarget((t) => { void toggleCardAt(t.sid, t.word) }) },
  m: () => { _runTarget((t) => { void toggleExcerptAt(t.pid, t.sid) }) },
  p: () => { _runTarget((t) => { speak(t.word ?? t.text) }) },
})

const SHIFT_KEYS: Readonly<Record<string, () => void>> = Object.freeze({
  '*': () => { void toggleArtStar() },
  U: () => { void toggleArtRead() },
  T: () => { _runTarget((t) => { void toggleSentPin(t.pid, t.sid, t.text) }) },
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
      if (ev.key === KEY_ESC) {
        _handleEsc(keysOpen, setKeysOpen)
        return
      }
      if (_isEditing(ev.target) || _sysKey(ev, keysOpen, setKeysOpen)) {
        return
      }
      if (appStore.get().route.mode === VIEW_MODE.READ) {
        _handleReadKey(ev)
      }
    }
    window.addEventListener(EVT_KEY, onKey)
    return () => {
      window.removeEventListener(EVT_KEY, onKey)
    }
  }, [keysOpen, setKeysOpen])
}

function _isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  return EDIT_TAGS.has(target.tagName) || target.isContentEditable
}

function _handleEsc(keysOpen: boolean, setKeysOpen: (open: boolean) => void): void {
  if (keysOpen) {
    setKeysOpen(false)
    return
  }
  if (appStore.get().panel !== PANEL.NONE) {
    closePanel()
    return
  }
  if (readerStore.get().look) {
    closeLook()
    return
  }
  if (appStore.get().dock) {
    toggleDock()
  }
}

function _sysKey(
  ev: KeyboardEvent,
  keysOpen: boolean,
  setKeysOpen: (open: boolean) => void,
): boolean {
  const mod = ev.metaKey || ev.ctrlKey
  if (ev.key === KEY_QMARK && !mod) {
    ev.preventDefault()
    setKeysOpen(!keysOpen)
    return true
  }
  if (ev.key === KEY_BSLASH && !ev.altKey) {
    ev.preventDefault()
    toggleDock()
    return true
  }
  if (!mod && !ev.altKey && ev.key.toLowerCase() === KEY_R) {
    ev.preventDefault()
    void runSync()
    return true
  }
  if (!mod) {
    return false
  }
  return _modKey(ev, keysOpen, setKeysOpen)
}

function _modKey(
  ev: KeyboardEvent,
  keysOpen: boolean,
  setKeysOpen: (open: boolean) => void,
): boolean {
  if (ev.key === KEY_SLASH) {
    ev.preventDefault()
    setKeysOpen(!keysOpen)
    return true
  }
  if (ev.shiftKey && ev.key.toLowerCase() === KEY_F) {
    ev.preventDefault()
    toggleSide()
    return true
  }
  if (ev.ctrlKey && !ev.metaKey && _switchModeKey(ev.key)) {
    ev.preventDefault()
    return true
  }
  return _fontKey(ev)
}

function _switchModeKey(key: string): boolean {
  const mode = MODE_KEYS[key]
  if (!mode) {
    return false
  }
  setMode(mode)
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
  if (ev.altKey) {
    _runAlt(ev)
    return
  }
  if (ev.metaKey || ev.ctrlKey) {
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

function _runTarget(fn: (target: ActiveSent) => void): void {
  const snap = readerStore.get()
  if (snap.look) {
    fn({ pid: snap.look.pid, sid: snap.look.sid, text: snap.look.sentence, word: snap.look.word })
    return
  }
  const sid = snap.hoverSid ?? snap.focusSid
  const hit = sid && snap.detail ? _findSent(activeParas(snap.detail), sid) : null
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
