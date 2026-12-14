import type { CSSProperties, ReactElement } from 'react'
import { Volume2 } from 'lucide-react'
import type { Card, CardTarget, SrsGrade } from '@easy-rss/shared'
import { IconBtn } from '@/components/chrome/IconBtn'
import { useCardDrag } from '@/components/review/useCardDrag'
import { markTargets } from '@/domain/review'
import type { DragPose } from '@/domain/review'

const ZERO_Z = '0px'
const GLOSS_SEP = ' '

export interface ReviewCardProps {
  readonly card: Card
  readonly flipped: boolean
  readonly flyGrade: SrsGrade | null
  readonly onCardTap: () => void
  readonly onGrade: (grade: SrsGrade) => void
  readonly onOrigin: () => void
  readonly onSpeak: () => void
  readonly onDrag: (pose: DragPose | null) => void
}

export function ReviewCard(props: ReviewCardProps): ReactElement {
  const { card, flipped, flyGrade } = props
  const drag = useCardDrag({
    flipped,
    locked: flyGrade !== null,
    onTap: props.onCardTap,
    onGrade: props.onGrade,
    onDrag: props.onDrag,
  })
  const parts = markTargets(card.text, card.targets)

  return (
    <div
      className="review-card"
      role="group"
      aria-label="Sentence card"
      data-flipped={flipped || undefined}
      data-dragging={Boolean(drag.pose) || undefined}
      data-fly={flyGrade ?? undefined}
      style={_dragStyle(drag.pose)}
      onPointerDown={drag.onDown}
      onPointerMove={drag.onMove}
      onPointerUp={drag.onEnd}
      onPointerCancel={drag.onCancel}
      onClick={drag.onClick}
    >
      <CardTop
        card={card}
        onOrigin={props.onOrigin}
        onSpeak={props.onSpeak}
      />
      <div className="review-front" data-content>
        {parts.map((part, idx) =>
          part.hit ? (
            <mark key={idx} className="review-mark">
              {part.text}
            </mark>
          ) : (
            <span key={idx}>{part.text}</span>
          ),
        )}
      </div>
      <CardBack card={card} flipped={flipped} />
    </div>
  )
}

interface CardTopProps {
  readonly card: Card
  readonly onOrigin: () => void
  readonly onSpeak: () => void
}

function CardTop({ card, onOrigin, onSpeak }: CardTopProps): ReactElement {
  return (
    <div className="review-top">
      <button
        type="button"
        className="review-origin"
        aria-label="Source"
        data-content
        disabled={!card.articleId}
        onClick={onOrigin}
      >
        <span className="review-dot" style={_dotStyle(card.color)} aria-hidden="true" />
        {card.feedTitle ? <span className="review-feed">{card.feedTitle}</span> : null}
        {card.title ? <span className="review-title">{card.title}</span> : null}
      </button>
      <IconBtn
        label="Pronunciation"
        keycap="P"
        className="review-audio"
        onPress={onSpeak}
      >
        <Volume2 size={18} strokeWidth={1.75} />
      </IconBtn>
    </div>
  )
}

interface CardBackProps {
  readonly card: Card
  readonly flipped: boolean
}

function CardBack({ card, flipped }: CardBackProps): ReactElement {
  return (
    <div className="review-back" aria-hidden={!flipped}>
      <div className="review-back-in">
        {card.trans ? (
          <p className="review-trans" lang="zh-Hans" data-content>
            {card.trans}
          </p>
        ) : null}
        {card.targets.length > 0 ? (
          <ul className="review-targets" data-content>
            {card.targets.map((item) => (
              <li key={item.lemma} className="review-target">
                <strong className="review-word">{item.word}</strong>
                {item.ipa ? <em className="review-ipa">{item.ipa}</em> : null}
                {_glossText(item) ? (
                  <span className="review-def" lang="zh-Hans">
                    {_glossText(item)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}

function _dotStyle(color: string): CSSProperties | undefined {
  return color ? { backgroundColor: color } : undefined
}

function _dragStyle(pose: DragPose | null): CSSProperties | undefined {
  if (!pose) {
    return undefined
  }
  return {
    transform: `translate3d(${String(pose.dx)}px, ${String(pose.dy)}px, ${ZERO_Z}) rotate(${String(pose.angle)}deg)`,
  }
}

function _glossText(target: CardTarget): string {
  const pos = target.pos.trim()
  const mean = target.meaning.trim()
  if (pos && mean) {
    return `${pos}${GLOSS_SEP}${mean}`
  }
  return pos || mean
}
