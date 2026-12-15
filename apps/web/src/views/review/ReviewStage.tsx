import type { ReactElement, RefObject } from 'react'
import type { Card, SrsGrade } from '@easy-rss/shared'
import { GradeDots } from '@/components/review/GradeDots'
import { ReviewCard } from '@/components/review/ReviewCard'
import { InkCeremony } from '@/components/review/ReviewStates'
import { REVIEW_STAGE, reviewStage } from '@/domain/review'
import type { ReviewSnap } from '@/store/review-store'

export interface ReviewStageProps {
  readonly rev: ReviewSnap
  readonly card: Card | null
  readonly stackRef: RefObject<HTMLDivElement | null>
  readonly cardRef: RefObject<HTMLElement | null>
  readonly onReveal: () => void
  readonly onTogglePeek: () => void
  readonly onGrade: (grade: SrsGrade) => void
}

export function ReviewStage(props: ReviewStageProps): ReactElement {
  const { rev, card } = props
  const stage = reviewStage(rev.loaded, rev.queue.length)
  if (stage === REVIEW_STAGE.WAIT) {
    return <div className="review-main" />
  }
  if (card) {
    return (
      <div className="review-main">
        <div className="review-pack" data-revealed={rev.revealed || undefined}>
          <ReviewCard
            card={card}
            revealed={rev.revealed}
            peekOpen={rev.peekOpen}
            pulsed={rev.pulseId === card.id}
            stackRef={props.stackRef}
            cardRef={props.cardRef}
            onReveal={props.onReveal}
            onTogglePeek={props.onTogglePeek}
            onSwipeGrade={props.onGrade}
          />
          <GradeDots revealed={rev.revealed} next={card.next} onGrade={props.onGrade} />
        </div>
      </div>
    )
  }
  const doneNum = rev.stats?.doneToday ?? rev.doneCount
  const nextDue = rev.deckStats?.nextDueAt ?? rev.stats?.nextDueAt ?? null
  return (
    <div className="review-main">
      <InkCeremony doneCount={doneNum} nextDueAt={nextDue} now={Date.now()} />
    </div>
  )
}
