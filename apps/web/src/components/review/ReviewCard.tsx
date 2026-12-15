import type {
  CSSProperties,
  KeyboardEvent,
  ReactElement,
  RefObject,
} from 'react'
import { TextQuote } from 'lucide-react'
import type { Card, CardTarget, SrsGrade } from '@easy-rss/shared'
import { useCardDrag } from '@/components/review/useCardDrag'
import { glossText, markTargets } from '@/domain/review'
import type { DragPose } from '@/domain/review'

const KEY_ENTER = 'Enter'
const KEY_SPACE = ' '

export interface ReviewCardProps {
  readonly card: Card
  readonly revealed: boolean
  readonly peekOpen: boolean
  readonly pulsed: boolean
  readonly stackRef: RefObject<HTMLDivElement | null>
  readonly cardRef: RefObject<HTMLElement | null>
  readonly onReveal: () => void
  readonly onTogglePeek: () => void
  readonly onSwipeGrade: (grade: SrsGrade) => void
}

export function ReviewCard(props: ReviewCardProps): ReactElement {
  const { card, revealed, peekOpen, pulsed } = props
  const drag = useCardDrag({
    revealed,
    onReveal: props.onReveal,
    onGrade: props.onSwipeGrade,
  })

  return (
    <div ref={props.stackRef} className="review-stack">
      <i className="card-under" aria-hidden="true" />
      <i className="card-under" aria-hidden="true" />
      <article
        ref={props.cardRef}
        className="index-card"
        role="button"
        tabIndex={0}
        aria-label="Reveal sentence"
        aria-expanded={revealed}
        data-pulse={pulsed || undefined}
        data-swiping={Boolean(drag.pose) || undefined}
        style={_poseStyle(card.color, drag.pose)}
        onPointerDown={drag.onDown}
        onPointerMove={drag.onMove}
        onPointerUp={drag.onEnd}
        onPointerCancel={drag.onCancel}
        onClick={drag.onClick}
        onKeyDown={(ev) => _onCardKey(ev, props.onReveal)}
      >
        <CardHead card={card} peekOpen={peekOpen} onTogglePeek={props.onTogglePeek} />
        <QuestionText text={card.text} targets={card.targets} />
        <CardAnswer trans={card.trans} targets={card.targets} revealed={revealed} />
      </article>
    </div>
  )
}

function QuestionText({
  text,
  targets,
}: {
  readonly text: string
  readonly targets: readonly CardTarget[]
}): ReactElement {
  const parts = markTargets(text, targets)
  return (
    <p className="card-question" data-content>
      {parts.map((part, idx) => (
        part.hit ? <mark key={idx}>{part.text}</mark> : <span key={idx}>{part.text}</span>
      ))}
    </p>
  )
}

function CardHead({
  card,
  peekOpen,
  onTogglePeek,
}: {
  readonly card: Card
  readonly peekOpen: boolean
  readonly onTogglePeek: () => void
}): ReactElement {
  return (
    <header className="card-head">
      <i
        className="shelf-dot"
        style={{ '--c': card.color } as CSSProperties}
        aria-hidden="true"
      />
      <span className="card-source" data-content>{card.title || card.feedTitle}</span>
      <button
        type="button"
        data-act="peek"
        aria-label="Peek context"
        title="Peek context"
        aria-pressed={peekOpen}
        onClick={(ev) => {
          ev.stopPropagation()
          onTogglePeek()
        }}
      >
        <TextQuote size={20} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </header>
  )
}

function CardAnswer({
  trans,
  targets,
  revealed,
}: {
  readonly trans: string
  readonly targets: readonly CardTarget[]
  readonly revealed: boolean
}): ReactElement {
  return (
    <div className="card-answer" aria-hidden={!revealed}>
      <div data-content>
        {trans ? <p className="card-trans" lang="zh-Hans">{trans}</p> : null}
        {targets.map((item) => (
          <div key={item.lemma} className="card-gloss">
            <b>{item.word}</b>
            {item.ipa ? <em>{item.ipa}</em> : null}
            {glossText(item) ? <span lang="zh-Hans">{glossText(item)}</span> : null}
          </div>
        ))}
      </div>
    </div>
  )
}

function _onCardKey(ev: KeyboardEvent<HTMLElement>, onReveal: () => void): void {
  if (ev.target !== ev.currentTarget) {
    return
  }
  if (ev.key === KEY_ENTER || ev.key === KEY_SPACE) {
    ev.preventDefault()
    onReveal()
  }
}

function _poseStyle(color: string, pose: DragPose | null): CSSProperties {
  if (!pose) {
    return { '--c': color } as CSSProperties
  }
  return {
    '--c': color,
    transform: `translateX(${String(pose.dx)}px) rotate(${String(pose.angle)}deg)`,
  } as CSSProperties
}
