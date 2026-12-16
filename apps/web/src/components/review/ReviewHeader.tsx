import type { CSSProperties, ReactElement } from 'react'
import { LayoutGrid, Undo2, X } from 'lucide-react'
import type { Board } from '@easy-rss/shared'
import { ProgressArc } from '@/components/shelf/ProgressArc'
import { deckSlot, roundProgress } from '@/domain/review'
import { boardCloth } from '@/domain/theme'

const STROKE = 1.7

export interface ReviewHeaderProps {
  readonly boards: readonly Board[]
  readonly deckId: string | null
  readonly doneCount: number
  readonly baseTotal: number
  readonly undoSeq: number | null
  readonly onClose: () => void
  readonly onDeck: (deckId: string | null) => void
  readonly onUndo: () => void
}

export function ReviewHeader(props: ReviewHeaderProps): ReactElement {
  const prog = roundProgress(props.doneCount, props.baseTotal)
  const canUndo = props.undoSeq !== null

  return (
    <header className="review-top">
      <button
        type="button"
        aria-label="Close review"
        title="Close review  Esc"
        onClick={props.onClose}
      >
        <X size={20} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <DeckCapsule
        boards={props.boards}
        deckId={props.deckId}
        onDeck={props.onDeck}
      />
      <div className="review-stats">
        <span className="review-prog">
          <ProgressArc pct={prog.pct} className="review-arc" />
          <span>{prog.done} / {prog.total}</span>
        </span>
        <button
          type="button"
          className="review-undo"
          aria-label="Undo rating"
          title="Undo rating  ⌘Z"
          disabled={!canUndo}
          onClick={props.onUndo}
        >
          {canUndo ? <ProgressArc key={props.undoSeq} pct={100} drain /> : null}
          <Undo2 size={19} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}

function DeckCapsule({
  boards,
  deckId,
  onDeck,
}: {
  readonly boards: readonly Board[]
  readonly deckId: string | null
  readonly onDeck: (deckId: string | null) => void
}): ReactElement {
  const index = deckSlot(deckId, boards)
  return (
    <div
      className="review-decks"
      role="group"
      aria-label="Decks"
      style={{ '--index': index } as CSSProperties}
    >
      <i className="deck-slider" aria-hidden="true" />
      <button
        type="button"
        aria-label="All decks"
        title="All decks"
        aria-pressed={deckId === null}
        onClick={() => onDeck(null)}
      >
        <LayoutGrid size={18} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      {boards.map((board) => (
        <button
          key={board.id}
          type="button"
          aria-label={board.name}
          title={board.name}
          aria-pressed={deckId === board.id}
          onClick={() => onDeck(board.id)}
        >
          <i
            className="deck-dot"
            style={{ '--c': boardCloth(board.color).cloth } as CSSProperties}
            aria-hidden="true"
          />
        </button>
      ))}
    </div>
  )
}
