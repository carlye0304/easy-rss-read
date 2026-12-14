import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement, RefObject } from 'react'
import { SRS_GRADE, VIEW_MODE } from '@easy-rss/shared'
import type { Card, CardStats, SrsGrade } from '@easy-rss/shared'
import { GradeDots } from '@/components/review/GradeDots'
import { ReviewCard } from '@/components/review/ReviewCard'
import { ReviewDone, ReviewEmpty } from '@/components/review/ReviewStates'
import { REVIEW_STAGE, reviewPct, reviewStage } from '@/domain/review'
import type { DragPose, ReviewStage } from '@/domain/review'
import { PANEL, openSource, setMode, useApp } from '@/store/app-store'
import { loadReview, sendGrade, shiftQueue, useReview } from '@/store/review-store'
import { speak } from '@/util/speech'
import { useReviewKeys } from '@/views/review/useReviewKeys'

const FLY_MS = 180
const MAX_TINT_PCT = 6
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'
const MOBILE_W = 768
const PAD_MOBILE = 110
const PAD_DESKTOP = 24
const RATES_SEL = '.review-rates'
const SMOOTH = 'smooth'
const AUTO_SCROLL = 'auto'

interface FlyItem {
  readonly id: string
  readonly grade: SrsGrade
}

interface DragItem {
  readonly id: string
  readonly pose: DragPose
}

interface DeckAct {
  readonly card: Card | null
  readonly flipped: boolean
  readonly flyGrade: SrsGrade | null
  readonly dragPose: DragPose | null
  readonly onGrade: (grade: SrsGrade) => void
  readonly onCardTap: () => void
  readonly onOrigin: () => void
  readonly onDrag: (pose: DragPose | null) => void
}

export function ReviewView(): ReactElement {
  const { route, prefs, panel } = useApp()
  const { stats, queue, loaded } = useReview()
  const rootRef = useRef<HTMLElement | null>(null)
  const isReview = route.mode === VIEW_MODE.REVIEW
  const card = queue[0] ?? null
  const deck = useDeckState(card, rootRef)

  useEffect(() => {
    void loadReview(isReview ? route.cardId : null)
  }, [isReview, route.cardId])

  useAutoSpeak(isReview, prefs.autoSpeak, card)

  useReviewKeys({
    active: isReview && panel === PANEL.NONE,
    hasCard: card !== null,
    flipped: deck.flipped,
    locked: deck.flyGrade !== null,
    onSpace: deck.onCardTap,
    onGrade: deck.onGrade,
    onSpeak: () => _speakCard(card),
    onOrigin: deck.onOrigin,
  })

  const stage = reviewStage(loaded, stats, queue.length)
  const pct = reviewPct(stats, queue.length)

  return (
    <section
      ref={rootRef}
      className="review"
      aria-label="Review"
      data-tint={deck.dragPose?.grade}
      style={_tintStyle(deck.dragPose)}
    >
      <div className="review-bar" style={{ width: `${String(pct)}%` }} aria-hidden="true" />
      <ReviewBody
        stage={stage}
        stats={stats}
        deck={deck}
      />
    </section>
  )
}

interface ReviewBodyProps {
  readonly stage: ReviewStage
  readonly stats: CardStats | null
  readonly deck: DeckAct
}

function ReviewBody({ stage, stats, deck }: ReviewBodyProps): ReactElement | null {
  if (stage === REVIEW_STAGE.CARD && deck.card) {
    const { card } = deck
    return (
      <div className="review-deck">
        <ReviewCard
          key={card.id}
          card={card}
          flipped={deck.flipped}
          flyGrade={deck.flyGrade}
          onCardTap={deck.onCardTap}
          onGrade={deck.onGrade}
          onOrigin={deck.onOrigin}
          onSpeak={() => speak(card.text)}
          onDrag={deck.onDrag}
        />
        <GradeDots
          visible={deck.flipped}
          next={card.next}
          active={deck.dragPose?.grade ?? deck.flyGrade}
          disabled={!deck.flipped || deck.flyGrade !== null}
          onGrade={deck.onGrade}
        />
      </div>
    )
  }
  if (stage === REVIEW_STAGE.DONE) {
    return <ReviewDone nextDueAt={stats?.nextDueAt ?? null} now={Date.now()} />
  }
  if (stage === REVIEW_STAGE.EMPTY) {
    return <ReviewEmpty onRead={() => setMode(VIEW_MODE.READ)} />
  }
  return null
}

function useDeckState(card: Card | null, rootRef: RefObject<HTMLElement | null>): DeckAct {
  const [flipId, setFlipId] = useState<string | null>(null)
  const [fly, setFly] = useState<FlyItem | null>(null)
  const [drag, setDrag] = useState<DragItem | null>(null)

  const flipped = _matchesId(card, flipId)
  const flyGrade = _pickFly(card, fly)
  const dragPose = _pickDrag(card, drag)

  const onGrade = (grade: SrsGrade): void => {
    if (!card || !flipped || flyGrade !== null) {
      return
    }
    setFly({ id: card.id, grade })
    setDrag(null)
    void _completeGrade(card.id, grade, rootRef.current, () => setFly(null))
  }

  const onCardTap = (): void => {
    if (!card || flyGrade !== null) {
      return
    }
    if (flipped) {
      onGrade(SRS_GRADE.GOOD)
      return
    }
    setFlipId(card.id)
    _revealRates(rootRef.current)
  }

  return {
    card,
    flipped,
    flyGrade,
    dragPose,
    onGrade,
    onCardTap,
    onOrigin: () => _jumpOrigin(card),
    onDrag: (pose) => setDrag(card && pose ? { id: card.id, pose } : null),
  }
}

function useAutoSpeak(active: boolean, autoSpeak: boolean, card: Card | null): void {
  const cardId = card?.id ?? null
  const text = card?.text ?? ''
  useEffect(() => {
    if (active && autoSpeak && cardId && text) {
      speak(text)
    }
  }, [active, autoSpeak, cardId, text])
}

function _matchesId(card: Card | null, id: string | null): boolean {
  return card !== null && id === card.id
}

function _pickFly(card: Card | null, fly: FlyItem | null): SrsGrade | null {
  return card !== null && fly?.id === card.id ? fly.grade : null
}

function _pickDrag(card: Card | null, drag: DragItem | null): DragPose | null {
  return card !== null && drag?.id === card.id ? drag.pose : null
}

function _speakCard(card: Card | null): void {
  if (card) {
    speak(card.text)
  }
}

function _jumpOrigin(card: Card | null): void {
  if (card?.articleId) {
    openSource({ articleId: card.articleId, pid: card.pid, sid: card.sid })
  }
}

async function _completeGrade(
  id: string,
  grade: SrsGrade,
  root: HTMLElement | null,
  onClear: () => void,
): Promise<void> {
  try {
    await Promise.all([sendGrade(id, grade), _wait(_flyDuration())])
    shiftQueue(id)
    if (root) {
      root.scrollTop = 0
    }
  } finally {
    onClear()
  }
}

function _flyDuration(): number {
  return _isReduced() ? 0 : FLY_MS
}

function _isReduced(): boolean {
  return window.matchMedia(REDUCED_QUERY).matches
}

function _wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function _revealRates(root: HTMLElement | null): void {
  if (!root) {
    return
  }
  requestAnimationFrame(() => {
    const bar = root.querySelector(RATES_SEL)
    if (!bar) {
      return
    }
    const pad = window.innerWidth < MOBILE_W ? PAD_MOBILE : PAD_DESKTOP
    const over = bar.getBoundingClientRect().bottom + pad - window.innerHeight
    if (over > 0) {
      root.scrollBy({ top: over, behavior: _isReduced() ? AUTO_SCROLL : SMOOTH })
    }
  })
}

function _tintStyle(pose: DragPose | null): CSSProperties | undefined {
  if (!pose) {
    return undefined
  }
  const pct = `${String(Math.round(pose.ratio * MAX_TINT_PCT))}%`
  return { '--tint-pct': pct } as CSSProperties
}
