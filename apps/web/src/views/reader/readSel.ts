import type { WordTap } from '@/components/reader/SentenceSpan'
import { toggleSentPin } from '@/store/reader-store'
import { lookupAt, toggleCardAt, toggleExcerptAt } from '@/store/study-actions'

export interface SelHit {
  readonly text: string
  readonly pid: string
  readonly sid: string
  readonly sentence: string
  readonly top: number
  readonly left: number
  readonly width: number
  readonly bottom: number
}

export interface SentFallback {
  readonly pid: string
  readonly sid: string
  readonly text: string
  readonly word?: string
}

const COL_SEL = '.article-col'
const SENT_SEL = '[data-sid]'
const PARA_SEL = '[data-pid]'
const ATTR_SID = 'data-sid'
const ATTR_PID = 'data-pid'

let hoveredWord: WordTap | null = null

export function setHoverWord(tap: WordTap | null): void {
  hoveredWord = tap
}

export function runLookupKey(): void {
  const sel = _readSelection()
  if (sel) {
    void lookupAt({
      word: sel.text,
      sid: sel.sid,
      pid: sel.pid,
      sentence: sel.sentence,
      box: { top: sel.top, left: sel.left, width: sel.width, bottom: sel.bottom },
    })
    return
  }
  if (hoveredWord) {
    const tap = hoveredWord
    void lookupAt({
      word: tap.word,
      sid: tap.sid,
      pid: tap.pid,
      sentence: tap.sentence,
      box: { top: tap.top, left: tap.left, width: tap.width, bottom: tap.bottom },
    })
  }
}

export function runExcerptKey(fallback: SentFallback | null): void {
  const sel = _readSelection()
  if (sel) {
    window.getSelection()?.removeAllRanges()
    void toggleExcerptAt(sel.pid, sel.sid, sel.text)
    return
  }
  if (fallback) {
    void toggleExcerptAt(fallback.pid, fallback.sid)
  }
}

export function runCardKey(fallback: SentFallback | null): void {
  const sel = _readSelection()
  if (sel) {
    void toggleCardAt(sel.sid, sel.text)
    return
  }
  if (fallback) {
    void toggleCardAt(fallback.sid, fallback.word)
  }
}

export function runPinKey(fallback: SentFallback | null): void {
  const sel = _readSelection()
  if (sel) {
    void toggleSentPin(sel.pid, sel.sid, sel.sentence)
    return
  }
  if (fallback) {
    void toggleSentPin(fallback.pid, fallback.sid, fallback.text)
  }
}

function _readSelection(): SelHit | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    return null
  }
  const text = sel.toString().trim()
  if (!text) {
    return null
  }
  const range = sel.getRangeAt(0)
  const anchor = _selAnchor(range)
  if (!anchor) {
    return null
  }
  const rect = range.getBoundingClientRect()
  return {
    text,
    pid: anchor.pid,
    sid: anchor.sid,
    sentence: anchor.sentence || text,
    top: rect.top,
    left: rect.left,
    width: rect.width,
    bottom: rect.bottom,
  }
}

function _selAnchor(
  range: Range,
): { readonly pid: string; readonly sid: string; readonly sentence: string } | null {
  const host = _elemOf(range.commonAncestorContainer)
  if (!host?.closest(COL_SEL)) {
    return null
  }
  const sentEl = _closestSent(range.startContainer, host)
  if (!sentEl) {
    return null
  }
  const paraEl = sentEl.closest<HTMLElement>(PARA_SEL)
  const sid = sentEl.getAttribute(ATTR_SID)
  const pid = paraEl?.getAttribute(ATTR_PID)
  if (!sid || !pid) {
    return null
  }
  return { pid, sid, sentence: sentEl.textContent.trim() }
}

function _closestSent(node: Node, fallback: Element): HTMLElement | null {
  const start = _elemOf(node)
  return start?.closest<HTMLElement>(SENT_SEL) ?? fallback.closest<HTMLElement>(SENT_SEL)
}

function _elemOf(node: Node | null): Element | null {
  if (!node) {
    return null
  }
  return node instanceof Element ? node : node.parentElement
}
