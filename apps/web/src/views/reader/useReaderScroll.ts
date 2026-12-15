import { useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type { ArtDetail } from '@easy-rss/shared'
import {
  clearPulse,
  openDetail,
  reportReadPos,
  toggleArtRead,
} from '@/store/reader-store'
import { closeLook } from '@/store/study-actions'

const READ_THRESHOLD = 0.85
const SCROLL_STEP = 24
const PULSE_MS = 1700
const TOP_OFFSET = 72
const PROG_LOCK_MS = 380
const SHEET_GAP = 28
const SHEET_RATIO = 0.58
const MOBILE_MAX = 767
const ATTR_PID = 'data-pid'
const ATTR_SID = 'data-sid'
const BLOCK_CENTER: ScrollIntoViewOptions = { block: 'center' }

export interface AnchorSnap {
  readonly sid: string | null
  readonly pid: string | null
  readonly offset: number
}

export interface SyncOpts {
  readonly articleId: string | null
  readonly pid: string | null
  readonly sid: string | null
  readonly pulseAt: number
  readonly detail: ArtDetail | null
  readonly cleanOn: boolean
  readonly bilingual: boolean
  readonly fontSize: number
  readonly lookBoxBottom: number | null
  readonly viewRef: RefObject<HTMLDivElement | null>
  readonly lockRef: RefObject<number>
  readonly anchorRef: RefObject<AnchorSnap | null>
}

export interface ScrollInput {
  readonly host: HTMLDivElement
  readonly lastTopRef: RefObject<number>
  readonly anchorRef: RefObject<AnchorSnap | null>
  readonly lockRef: RefObject<number>
  readonly onScrollDown: (down: boolean) => void
  readonly hasLook: boolean
}

export function useReaderPos(opts: SyncOpts): void {
  const { articleId, pid, sid, pulseAt, detail, viewRef, lockRef, anchorRef } = opts
  const detailId = detail?.id ?? null
  const savedPid = detail?.readPos?.pid ?? null
  const restoredRef = useRef<string | null>(null)

  useEffect(() => {
    if (articleId) {
      void openDetail(articleId, sid)
    }
  }, [articleId, sid])

  useEffect(() => {
    const host = viewRef.current
    if (!host || !detailId || detailId !== articleId) {
      return undefined
    }
    const key = `${detailId}:${pid ?? ''}:${sid ?? ''}:${String(pulseAt)}`
    if (restoredRef.current === key) {
      return undefined
    }
    restoredRef.current = key
    _lockScroll(lockRef)
    const target = _findAnchorEl(host, sid, pid, savedPid)
    if (target) {
      target.scrollIntoView(_scrollOpts(Boolean(sid || pid)))
    } else {
      host.scrollTop = 0
    }
    anchorRef.current = _captureAnchor(host)
    if (!sid) {
      return undefined
    }
    const timer = setTimeout(clearPulse, PULSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [detailId, articleId, pid, sid, pulseAt, savedPid, viewRef, lockRef, anchorRef])

  _useReflow(opts)
  _useSheetDodge(opts.lookBoxBottom, viewRef, lockRef)
}

export function trackScroll(input: ScrollInput): void {
  const locked = Date.now() < input.lockRef.current
  const el = input.host
  const snap = _captureAnchor(el)
  if (snap) {
    input.anchorRef.current = snap
  }
  if (locked) {
    input.lastTopRef.current = el.scrollTop
    return
  }
  if (input.hasLook) {
    closeLook()
  }
  const top = el.scrollTop
  const delta = top - input.lastTopRef.current
  if (Math.abs(delta) >= SCROLL_STEP) {
    input.lastTopRef.current = top
    const nearEnd = top + el.clientHeight >= el.scrollHeight - TOP_OFFSET
    input.onScrollDown(delta > 0 && top > SCROLL_STEP && !nearEnd)
  }
  const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight)
  const ratio = Math.min(1, Math.max(0, top / maxScroll))
  if (snap?.pid) {
    reportReadPos(snap.pid, ratio)
  }
  if (ratio >= READ_THRESHOLD) {
    void toggleArtRead(true)
  }
}

function _useReflow(opts: SyncOpts): void {
  const { cleanOn, bilingual, fontSize, viewRef, anchorRef, lockRef } = opts
  const prevRef = useRef({ cleanOn, bilingual, fontSize })

  useLayoutEffect(() => {
    const prev = prevRef.current
    const changed = (
      prev.cleanOn !== cleanOn
      || prev.bilingual !== bilingual
      || prev.fontSize !== fontSize
    )
    prevRef.current = { cleanOn, bilingual, fontSize }
    const host = viewRef.current
    const snap = anchorRef.current
    if (!changed || !host || !snap) {
      return
    }
    const el = _resolveSnapEl(host, snap)
    if (!el) {
      return
    }
    _lockScroll(lockRef)
    const hostTop = host.getBoundingClientRect().top
    const curOffset = el.getBoundingClientRect().top - hostTop
    host.scrollTop += curOffset - snap.offset
  }, [cleanOn, bilingual, fontSize, viewRef, anchorRef, lockRef])
}

function _useSheetDodge(
  wordBottom: number | null,
  viewRef: RefObject<HTMLDivElement | null>,
  lockRef: RefObject<number>,
): void {
  useEffect(() => {
    const host = viewRef.current
    if (!host || wordBottom === null || window.innerWidth > MOBILE_MAX) {
      return undefined
    }
    let curBottom = wordBottom
    const dodge = (): void => {
      const sheet = document.querySelector('.word-bubble')
      const sheetTop = sheet?.getBoundingClientRect().top ?? (window.innerHeight * SHEET_RATIO)
      const overlap = curBottom + SHEET_GAP - sheetTop
      if (overlap > 0) {
        _lockScroll(lockRef)
        host.scrollTop += overlap
        curBottom -= overlap
      }
    }
    const raf = requestAnimationFrame(dodge)
    const sheetEl = document.querySelector('.word-bubble')
    const obs = sheetEl ? new ResizeObserver(dodge) : null
    if (sheetEl && obs) {
      obs.observe(sheetEl)
    }
    return () => {
      cancelAnimationFrame(raf)
      obs?.disconnect()
    }
  }, [wordBottom, viewRef, lockRef])
}

function _captureAnchor(host: HTMLDivElement): AnchorSnap | null {
  const hostTop = host.getBoundingClientRect().top
  const threshold = hostTop + TOP_OFFSET
  const sents = host.querySelectorAll('[data-sid]')
  for (const sent of sents) {
    const rect = sent.getBoundingClientRect()
    if (rect.bottom >= threshold) {
      const para = sent.closest('[data-pid]')
      return {
        sid: sent.getAttribute(ATTR_SID),
        pid: para?.getAttribute(ATTR_PID) ?? null,
        offset: rect.top - hostTop,
      }
    }
  }
  const blocks = host.querySelectorAll('[data-pid]')
  for (const block of blocks) {
    const rect = block.getBoundingClientRect()
    if (rect.bottom >= threshold) {
      return {
        sid: null,
        pid: block.getAttribute(ATTR_PID),
        offset: rect.top - hostTop,
      }
    }
  }
  return null
}

function _lockScroll(lockRef: RefObject<number>): void {
  lockRef.current = Date.now() + PROG_LOCK_MS
}

function _resolveSnapEl(host: HTMLDivElement, snap: AnchorSnap): Element | null {
  if (snap.sid) {
    const hit = host.querySelector(`[data-sid="${CSS.escape(snap.sid)}"]`)
    if (hit) {
      return hit
    }
  }
  if (snap.pid) {
    return host.querySelector(`[data-pid="${CSS.escape(snap.pid)}"]`)
  }
  return null
}

function _findAnchorEl(
  host: HTMLDivElement,
  sid: string | null,
  pid: string | null,
  savedPid: string | null,
): Element | null {
  if (sid) {
    return host.querySelector(`[data-sid="${CSS.escape(sid)}"]`)
  }
  const targetPid = pid ?? savedPid
  if (targetPid) {
    return host.querySelector(`[data-pid="${CSS.escape(targetPid)}"]`)
  }
  return null
}

const REDUCE_Q = '(prefers-reduced-motion: reduce)'
const SMOOTH_CENTER: ScrollIntoViewOptions = { block: 'center', behavior: 'smooth' }

function _scrollOpts(explicit: boolean): ScrollIntoViewOptions {
  if (!explicit || window.matchMedia(REDUCE_Q).matches) {
    return BLOCK_CENTER
  }
  return SMOOTH_CENTER
}
