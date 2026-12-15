import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactElement } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import type { Card, CardPeek } from '@easy-rss/shared'
import { feedInitial } from '@/domain/shelf'

const STROKE = 1.7
const DISMISS_DY = 56
const MOBILE_W = 768
const BTN_SEL = 'button'
const PX_UNIT = 'px'

export interface PeekDrawerProps {
  readonly open: boolean
  readonly card: Card | null
  readonly peek: CardPeek | null
  readonly onClose: () => void
  readonly onOrigin: () => void
}

interface PeekFields {
  readonly title: string
  readonly feedTitle: string
  readonly color: string
  readonly before: string
  readonly sentence: string
  readonly after: string
}

const EMPTY_PEEK: PeekFields = Object.freeze({
  title: '',
  feedTitle: '',
  color: '',
  before: '',
  sentence: '',
  after: '',
})

interface SheetPull {
  readonly pullY: number
  readonly onDown: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLDivElement>) => void
  readonly onEnd: () => void
}

export function PeekDrawer(props: PeekDrawerProps): ReactElement {
  const asideRef = useRef<HTMLElement>(null)
  const pull = useSheetPull(props.onClose)
  const view = _resolvePeek(props.card, props.peek)

  useEffect(() => {
    if (props.open && asideRef.current) {
      asideRef.current.scrollTop = 0
    }
  }, [props.open, props.card?.id])

  return (
    <aside
      ref={asideRef}
      className="peek-drawer"
      aria-label="Sentence context"
      data-open={props.open || undefined}
      data-pull={pull.pullY > 0 || undefined}
      inert={!props.open}
      style={_pullStyle(pull.pullY)}
    >
      <PeekHead
        feedTitle={view.feedTitle}
        color={view.color}
        canJump={Boolean(props.card?.articleId)}
        onOrigin={props.onOrigin}
        onClose={props.onClose}
        pull={pull}
      />
      <PeekBody view={view} />
    </aside>
  )
}

function PeekHead({
  feedTitle,
  color,
  canJump,
  onOrigin,
  onClose,
  pull,
}: {
  readonly feedTitle: string
  readonly color: string
  readonly canJump: boolean
  readonly onOrigin: () => void
  readonly onClose: () => void
  readonly pull: SheetPull
}): ReactElement {
  return (
    <div
      className="peek-source"
      style={{ '--c': color } as CSSProperties}
      onPointerDown={pull.onDown}
      onPointerMove={pull.onMove}
      onPointerUp={pull.onEnd}
      onPointerCancel={pull.onEnd}
    >
      <span className="peek-feed" data-content>
        <i className="mag-initial" aria-hidden="true">{feedInitial(feedTitle)}</i>
        <span>{feedTitle}</span>
      </span>
      <div className="peek-acts">
        {canJump ? (
          <button type="button" aria-label="Open in studio" title="Open in studio" onClick={onOrigin}>
            <ArrowUpRight size={18} strokeWidth={STROKE} aria-hidden="true" />
          </button>
        ) : null}
        <button type="button" aria-label="Close context" title="Close context" onClick={onClose}>
          <X size={19} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function PeekBody({ view }: { readonly view: PeekFields }): ReactElement {
  return (
    <div className="peek-body" data-content>
      {view.title ? <h2>{view.title}</h2> : null}
      {view.before ? <p>{view.before}</p> : null}
      {view.sentence ? (
        <p className="peek-current">
          <span className="peek-hl">{view.sentence}</span>
        </p>
      ) : null}
      {view.after ? <p>{view.after}</p> : null}
    </div>
  )
}

function useSheetPull(onClose: () => void): SheetPull {
  const [pullY, setPullY] = useState(0)
  const startRef = useRef<{ id: number; posY: number } | null>(null)

  const onDown = (ev: PointerEvent<HTMLDivElement>): void => {
    if (window.innerWidth >= MOBILE_W) {
      return
    }
    if (ev.target instanceof Element && ev.target.closest(BTN_SEL)) {
      return
    }
    startRef.current = { id: ev.pointerId, posY: ev.clientY }
    ev.currentTarget.setPointerCapture(ev.pointerId)
  }

  const onMove = (ev: PointerEvent<HTMLDivElement>): void => {
    const cur = startRef.current
    if (!cur || cur.id !== ev.pointerId) {
      return
    }
    setPullY(Math.max(0, ev.clientY - cur.posY))
  }

  const onEnd = (): void => {
    if (!startRef.current) {
      return
    }
    startRef.current = null
    const finalY = pullY
    setPullY(0)
    if (finalY > DISMISS_DY) {
      onClose()
    }
  }

  return { pullY, onDown, onMove, onEnd }
}

function _resolvePeek(card: Card | null, peek: CardPeek | null): PeekFields {
  const base = _cardBase(card)
  if (!peek) {
    return base
  }
  return {
    title: peek.title || base.title,
    feedTitle: peek.feedTitle || base.feedTitle,
    color: peek.color || base.color,
    before: peek.before,
    sentence: peek.sentence || base.sentence,
    after: peek.after,
  }
}

function _cardBase(card: Card | null): PeekFields {
  if (!card) {
    return EMPTY_PEEK
  }
  return {
    title: card.title,
    feedTitle: card.feedTitle,
    color: card.color,
    before: '',
    sentence: card.text,
    after: '',
  }
}

function _pullStyle(pullY: number): CSSProperties | undefined {
  if (pullY <= 0) {
    return undefined
  }
  return { transform: `translateY(${String(pullY)}${PX_UNIT})` }
}
