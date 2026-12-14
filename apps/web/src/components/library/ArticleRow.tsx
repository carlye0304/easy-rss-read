import { useRef, useState } from 'react'
import type { PointerEvent, ReactElement } from 'react'
import { CircleDot, Star } from 'lucide-react'
import type { Article } from '@easy-rss/shared'
import { relTime } from '@/domain/format'

export interface ArticleRowProps {
  readonly article: Article
  readonly current: boolean
  readonly now: number
  readonly onOpen: (id: string) => void
  readonly onRead: (article: Article) => void
  readonly onStar: (article: Article) => void
}

const SWIPE_START = 20
const SWIPE_COMMIT = 56
const SWIPE_CAP = 72
const ANGLE_RATIO = 1.5
const EDGE_GUARD_PX = 20
const MOUSE_PTR = 'mouse'
const DIR_RIGHT = 'right'
const DIR_LEFT = 'left'

export function ArticleRow(props: ArticleRowProps): ReactElement {
  const { article, current, now, onOpen } = props
  const swipe = useRowSwipe(article, props.onRead, props.onStar)
  const style = swipe.dx ? { transform: `translateX(${String(swipe.dx)}px)` } : undefined

  return (
    <div className="entry-slot">
      {swipe.dx !== 0 ? <RowSwipeHint dx={swipe.dx} /> : null}
      <button
        type="button"
        className="entry"
        data-unread={!article.read || undefined}
        aria-current={current || undefined}
        style={style}
        onPointerDown={swipe.onDown}
        onPointerMove={swipe.onMove}
        onPointerUp={swipe.onEnd}
        onPointerCancel={swipe.onCancel}
        onClick={() => {
          if (swipe.consumeSwipe()) {
            return
          }
          onOpen(article.id)
        }}
      >
        <RowMeta article={article} now={now} />
        <span className="entry-title" data-content="title">
          {!article.read ? <span className="unread-dot" aria-hidden="true" /> : null}
          {article.title}
        </span>
        {article.summary ? (
          <span className="entry-dek" data-content="summary">{article.summary}</span>
        ) : null}
      </button>
    </div>
  )
}

interface RowTrack {
  x: number
  y: number
  id: number
  locked: boolean
}

interface RowSwipe {
  readonly dx: number
  readonly onDown: (ev: PointerEvent<HTMLButtonElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLButtonElement>) => void
  readonly onEnd: () => void
  readonly onCancel: () => void
  readonly consumeSwipe: () => boolean
}

function useRowSwipe(
  article: Article,
  onRead: (item: Article) => void,
  onStar: (item: Article) => void,
): RowSwipe {
  const [dx, setDx] = useState(0)
  const dxRef = useRef(0)
  const startRef = useRef<RowTrack | null>(null)
  const swipedRef = useRef(false)
  const onDown = (ev: PointerEvent<HTMLButtonElement>): void => {
    if (ev.pointerType === MOUSE_PTR || ev.clientX < EDGE_GUARD_PX) {
      return
    }
    swipedRef.current = false
    dxRef.current = 0
    startRef.current = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, locked: false }
  }
  const onEnd = (): void => {
    const finalDx = dxRef.current
    startRef.current = null
    dxRef.current = 0
    setDx(0)
    if (finalDx >= SWIPE_COMMIT) {
      onRead(article)
    } else if (finalDx <= -SWIPE_COMMIT) {
      onStar(article)
    }
  }
  const onCancel = (): void => {
    startRef.current = null
    dxRef.current = 0
    setDx(0)
  }
  return {
    dx,
    onDown,
    onMove: (ev) => { _moveRow(ev, startRef, swipedRef, dxRef, setDx) },
    onEnd,
    onCancel,
    consumeSwipe: () => {
      const hit = swipedRef.current
      swipedRef.current = false
      return hit
    },
  }
}

function _moveRow(
  ev: PointerEvent<HTMLButtonElement>,
  startRef: { current: RowTrack | null },
  swipedRef: { current: boolean },
  dxRef: { current: number },
  setDx: (dx: number) => void,
): void {
  const start = startRef.current
  if (!start || start.id !== ev.pointerId) {
    return
  }
  const moveX = ev.clientX - start.x
  const moveY = ev.clientY - start.y
  if (!start.locked && Math.abs(moveY) > Math.abs(moveX) * ANGLE_RATIO) {
    startRef.current = null
    dxRef.current = 0
    setDx(0)
    return
  }
  if (!start.locked && Math.abs(moveX) < SWIPE_START) {
    return
  }
  if (!start.locked) {
    start.locked = true
    _captureBtn(ev.currentTarget, ev.pointerId)
  }
  swipedRef.current = true
  const next = Math.max(-SWIPE_CAP, Math.min(SWIPE_CAP, moveX))
  dxRef.current = next
  setDx(next)
}

function _captureBtn(el: HTMLButtonElement, id: number): void {
  try {
    el.setPointerCapture(id)
  } catch {
    // 合成事件缺少活动指针时静默跳过
  }
}

function RowMeta({
  article,
  now,
}: {
  readonly article: Article
  readonly now: number
}): ReactElement {
  const feedLabel = article.feedTitle || article.author || _hostOf(article.url)
  return (
    <span className="entry-meta">
      <i className="feed-dot" style={{ background: article.color }} aria-hidden="true" />
      <span className="entry-feed" data-content="feed">{feedLabel}</span>
      {article.starred ? (
        <Star size={12} strokeWidth={1.75} fill="currentColor" style={{ color: article.color }} />
      ) : null}
      <time className="entry-time">{relTime(article.pubAt, now)}</time>
    </span>
  )
}

function RowSwipeHint({ dx }: { readonly dx: number }): ReactElement {
  return (
    <span className="row-swipe" data-dir={dx > 0 ? DIR_RIGHT : DIR_LEFT} aria-hidden="true">
      {dx > 0 ? <CircleDot size={18} strokeWidth={1.75} /> : <Star size={18} strokeWidth={1.75} />}
    </span>
  )
}

function _hostOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
