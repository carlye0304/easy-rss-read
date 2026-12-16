import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactElement, RefObject } from 'react'
import type { Card, SrsGrade } from '@easy-rss/shared'
import { PeekDrawer } from '@/components/review/PeekDrawer'
import { ReviewHeader } from '@/components/review/ReviewHeader'
import { PANEL, closeReview, openSource, setDeck, useApp } from '@/store/app-store'
import { loadBoards, useBoard } from '@/store/board-store'
import {
  closePeek,
  endSession,
  loadDeck,
  rateCurrent,
  revealCard,
  togglePeek,
  undoLastRate,
  useReview,
} from '@/store/review-store'
import type { ReviewSnap } from '@/store/review-store'
import { ReviewStage } from '@/views/review/ReviewStage'
import { flyOutCard, promoteStack } from '@/views/review/cardFlight'
import { useReviewKeys } from '@/views/review/useReviewKeys'
import '@/styles/review.css'

const PEEK_TRIG_SEL = '[data-act="peek"]'

export function ReviewView(): ReactElement {
  const app = useApp()
  const { boards } = useBoard()
  const rev = useReview()
  const deckId = app.route.boardId
  const card = rev.queue[0] ?? null
  const stackRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const onGrade = useGradeFlow(card, rev, stackRef, cardRef)

  useReviewBoot(deckId, boards.length === 0)
  useBindKeys(app.panel === PANEL.NONE, card, rev, onGrade)

  return (
    <section className="review-room" aria-label="Review" data-peeking={rev.peekOpen || undefined}>
      <ReviewHeader
        boards={boards}
        deckId={deckId}
        doneCount={rev.doneCount}
        baseTotal={rev.baseTotal}
        undoSeq={rev.lastUndo?.seq ?? null}
        onClose={closeReview}
        onDeck={setDeck}
        onUndo={undoLastRate}
      />
      <ReviewStage
        rev={rev}
        card={card}
        stackRef={stackRef}
        cardRef={cardRef}
        onReveal={revealCard}
        onTogglePeek={togglePeek}
        onGrade={onGrade}
      />
      <PeekDrawer
        open={rev.peekOpen}
        card={card}
        peek={card ? (rev.peeks[card.id] ?? null) : null}
        onClose={_dismissPeek}
        onOrigin={() => _jumpOrigin(card)}
      />
    </section>
  )
}

function useGradeFlow(
  card: Card | null,
  rev: ReviewSnap,
  stackRef: RefObject<HTMLDivElement | null>,
  cardRef: RefObject<HTMLElement | null>,
): (grade: SrsGrade) => void {
  const promoteRef = useRef(false)
  const cardId = card?.id ?? null

  useLayoutEffect(() => {
    if (!promoteRef.current) {
      return
    }
    promoteRef.current = false
    if (cardId) {
      promoteStack(stackRef.current)
    }
  }, [cardId, stackRef])

  return (grade: SrsGrade): void => {
    if (!card || !rev.revealed) {
      return
    }
    flyOutCard(cardRef.current, grade)
    promoteRef.current = true
    rateCurrent(grade)
  }
}

function useBindKeys(
  active: boolean,
  card: Card | null,
  rev: ReviewSnap,
  onGrade: (grade: SrsGrade) => void,
): void {
  useReviewKeys({
    active,
    hasCard: card !== null,
    revealed: rev.revealed,
    peekOpen: rev.peekOpen,
    canUndo: rev.lastUndo !== null,
    onReveal: revealCard,
    onGrade,
    onUndo: undoLastRate,
    onClosePeek: _dismissPeek,
    onCloseReview: closeReview,
  })
}

function useReviewBoot(deckId: string | null, needBoards: boolean): void {
  useEffect(() => {
    if (needBoards) {
      void loadBoards()
    }
  }, [needBoards])

  useEffect(() => {
    void loadDeck(deckId)
  }, [deckId])

  useEffect(() => () => {
    endSession()
  }, [])
}

function _dismissPeek(): void {
  closePeek()
  document.querySelector<HTMLElement>(PEEK_TRIG_SEL)?.focus({ preventScroll: true })
}

function _jumpOrigin(card: Card | null): void {
  if (card?.articleId) {
    openSource({ articleId: card.articleId, pid: card.pid, sid: card.sid })
  }
}
