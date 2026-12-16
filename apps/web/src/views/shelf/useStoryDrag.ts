import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { landStoryGhost, moveStoryGhost, spawnStoryGhost } from '@/views/shelf/shelfGhost'

const MOVE_PX = 5
const TOUCH_CANCEL_PX = 8
const LONG_PRESS_MS = 330
const SUPPRESS_MS = 80
const TOP_SCROLL_Y = 60
const TOP_SCROLL_DY = 18
const MOBILE_W = 768
const RACK_ZONE_Y = 320
const RACK_EDGE_X = 32
const RACK_SCROLL_DX = 12
const TOUCH_TYPE = 'touch'
const BTN_SEL = 'button'
const BOOK_SEL = '[data-book-id]'
const SCROLL_SEL = '.shelf-room'
const BOOK_ATTR = 'data-book-id'
const KEY_ESC = 'Escape'
const EVT_MOVE = 'pointermove'
const EVT_UP = 'pointerup'
const EVT_CANCEL = 'pointercancel'
const EVT_TOUCH = 'touchmove'
const EVT_KEY = 'keydown'

interface DragSession {
  articleId: string
  el: HTMLElement
  pointerId: number
  touch: boolean
  startX: number
  startY: number
  lastX: number
  lastY: number
  offX: number
  offY: number
  active: boolean
  ghost: HTMLElement | null
  acceptId: string | null
  timer: ReturnType<typeof setTimeout> | undefined
}

interface LoopCtx {
  readonly sessRef: RefObject<DragSession | null>
  readonly optsRef: RefObject<StoryDragOpts>
  readonly suppressRef: RefObject<boolean>
  readonly setDragId: (id: string | null) => void
  readonly setAcceptId: (id: string | null) => void
}

export interface StoryDragOpts {
  readonly shelfRef: RefObject<HTMLElement | null>
  readonly booksRef: RefObject<HTMLElement | null>
  readonly canDrop: (boardId: string, articleId: string) => boolean
  readonly onDrop: (boardId: string, articleId: string) => void
}

export interface StoryDrag {
  readonly dragArtId: string | null
  readonly acceptId: string | null
  readonly onCardDown: (ev: ReactPointerEvent<HTMLElement>, articleId: string) => void
  readonly consumeDrag: () => boolean
}

export function useStoryDrag(opts: StoryDragOpts): StoryDrag {
  const [dragId, setDragId] = useState<string | null>(null)
  const [acceptId, setAcceptId] = useState<string | null>(null)
  const sessRef = useRef<DragSession | null>(null)
  const suppressRef = useRef(false)
  const optsRef = useRef(opts)
  optsRef.current = opts

  _useDragLoop({
    sessRef,
    optsRef,
    suppressRef,
    setDragId,
    setAcceptId,
  })

  const onCardDown = (ev: ReactPointerEvent<HTMLElement>, articleId: string): void => {
    if (ev.button !== 0 || sessRef.current) {
      return
    }
    if (ev.target instanceof Element && ev.target.closest(BTN_SEL)) {
      return
    }
    sessRef.current = _initSession(ev, articleId, sessRef, setDragId)
  }

  return {
    dragArtId: dragId,
    acceptId,
    onCardDown,
    consumeDrag: () => suppressRef.current,
  }
}

function _useDragLoop(ctx: LoopCtx): void {
  const { sessRef, optsRef, suppressRef, setDragId, setAcceptId } = ctx
  useEffect(() => {
    const endDrag = (cancel: boolean): void => {
      _endSession(ctx, cancel)
    }
    const onMove = (ev: PointerEvent): void => {
      _handleMove(ev, sessRef, optsRef.current, setDragId, setAcceptId)
    }
    const onEnd = (ev: PointerEvent, cancel: boolean): void => {
      if (sessRef.current?.pointerId === ev.pointerId) {
        endDrag(cancel)
      }
    }
    return _bindEvents(
      onMove,
      (ev) => onEnd(ev, false),
      (ev) => onEnd(ev, true),
      () => Boolean(sessRef.current?.active),
      () => endDrag(true),
    )
  }, [optsRef, sessRef, setAcceptId, setDragId, suppressRef])
}

function _endSession(ctx: LoopCtx, cancel: boolean): void {
  const cur = ctx.sessRef.current
  if (!cur) {
    return
  }
  ctx.sessRef.current = null
  clearTimeout(cur.timer)
  if (!cur.active) {
    return
  }
  ctx.suppressRef.current = true
  setTimeout(() => {
    ctx.suppressRef.current = false
  }, SUPPRESS_MS)
  ctx.setDragId(null)
  ctx.setAcceptId(null)
  const boardId = !cancel ? cur.acceptId : null
  landStoryGhost(cur.ghost, boardId)
  if (boardId) {
    ctx.optsRef.current.onDrop(boardId, cur.articleId)
  }
}

function _bindEvents(
  onMove: (ev: PointerEvent) => void,
  onUp: (ev: PointerEvent) => void,
  onCancel: (ev: PointerEvent) => void,
  isActive: () => boolean,
  abort: () => void,
): () => void {
  const onTouch = (ev: TouchEvent): void => {
    if (isActive() && ev.cancelable) {
      ev.preventDefault()
    }
  }
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === KEY_ESC && isActive()) {
      ev.preventDefault()
      abort()
    }
  }
  window.addEventListener(EVT_MOVE, onMove, { passive: false })
  window.addEventListener(EVT_UP, onUp)
  window.addEventListener(EVT_CANCEL, onCancel)
  window.addEventListener(EVT_TOUCH, onTouch, { passive: false })
  window.addEventListener(EVT_KEY, onKey, true)
  return () => {
    window.removeEventListener(EVT_MOVE, onMove)
    window.removeEventListener(EVT_UP, onUp)
    window.removeEventListener(EVT_CANCEL, onCancel)
    window.removeEventListener(EVT_TOUCH, onTouch)
    window.removeEventListener(EVT_KEY, onKey, true)
    abort()
  }
}

function _initSession(
  ev: ReactPointerEvent<HTMLElement>,
  articleId: string,
  sessRef: RefObject<DragSession | null>,
  setDragId: (id: string | null) => void,
): DragSession {
  const touch = ev.pointerType === TOUCH_TYPE
  const sess: DragSession = {
    articleId,
    el: ev.currentTarget,
    pointerId: ev.pointerId,
    touch,
    startX: ev.clientX,
    startY: ev.clientY,
    lastX: ev.clientX,
    lastY: ev.clientY,
    offX: 0,
    offY: 0,
    active: false,
    ghost: null,
    acceptId: null,
    timer: undefined,
  }
  if (touch) {
    sess.timer = setTimeout(() => {
      if (sessRef.current === sess && !sess.active) {
        _activate(sess, setDragId)
      }
    }, LONG_PRESS_MS)
  }
  return sess
}

function _handleMove(
  ev: PointerEvent,
  sessRef: RefObject<DragSession | null>,
  opts: StoryDragOpts,
  setDragId: (id: string | null) => void,
  setAcceptId: (id: string | null) => void,
): void {
  const sess = sessRef.current
  if (!sess || sess.pointerId !== ev.pointerId) {
    return
  }
  sess.lastX = ev.clientX
  sess.lastY = ev.clientY
  const dist = Math.hypot(ev.clientX - sess.startX, ev.clientY - sess.startY)
  if (!sess.active && !_shouldStart(sess, dist, sessRef, setDragId)) {
    return
  }
  ev.preventDefault()
  if (sess.ghost) {
    moveStoryGhost(sess.ghost, ev.clientX - sess.offX, ev.clientY - sess.offY)
  }
  _autoScroll(ev.clientX, ev.clientY, opts.shelfRef.current, opts.booksRef.current)
  const hitId = _hitCoverId(ev.clientX, ev.clientY, sess.articleId, opts.canDrop)
  if (sess.acceptId !== hitId) {
    sess.acceptId = hitId
    setAcceptId(hitId)
  }
}

function _shouldStart(
  sess: DragSession,
  dist: number,
  sessRef: RefObject<DragSession | null>,
  setDragId: (id: string | null) => void,
): boolean {
  if (sess.touch) {
    if (dist >= TOUCH_CANCEL_PX) {
      clearTimeout(sess.timer)
      sessRef.current = null
    }
    return false
  }
  if (dist < MOVE_PX) {
    return false
  }
  _activate(sess, setDragId)
  return true
}

function _activate(sess: DragSession, setDragId: (id: string | null) => void): void {
  sess.active = true
  window.getSelection()?.removeAllRanges()
  const box = spawnStoryGhost(sess.el, sess.lastX, sess.lastY)
  sess.ghost = box.ghost
  sess.offX = box.offX
  sess.offY = box.offY
  setDragId(sess.articleId)
}

function _hitCoverId(
  posX: number,
  posY: number,
  articleId: string,
  canDrop: (boardId: string, articleId: string) => boolean,
): string | null {
  const hit = document.elementFromPoint(posX, posY)?.closest(BOOK_SEL)
  const boardId = hit?.getAttribute(BOOK_ATTR) ?? null
  return boardId && canDrop(boardId, articleId) ? boardId : null
}

function _autoScroll(
  posX: number,
  posY: number,
  shelf: HTMLElement | null,
  books: HTMLElement | null,
): void {
  const scroller = shelf?.closest<HTMLElement>(SCROLL_SEL) ?? shelf
  if (scroller && posY < TOP_SCROLL_Y) {
    scroller.scrollTop -= TOP_SCROLL_DY
  }
  if (books && window.innerWidth < MOBILE_W && posY < RACK_ZONE_Y) {
    if (posX < RACK_EDGE_X) {
      books.scrollLeft -= RACK_SCROLL_DX
    } else if (posX > window.innerWidth - RACK_EDGE_X) {
      books.scrollLeft += RACK_SCROLL_DX
    }
  }
}
