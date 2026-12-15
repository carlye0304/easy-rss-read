import type { CSSProperties, KeyboardEvent, ReactElement } from 'react'
import { FileText, Network, Plus } from 'lucide-react'
import type { Board, BoardPeek } from '@easy-rss/shared'
import { CoverPlate } from '@/components/shelf/CoverPlate'
import { STITCH_TOPS, coverDate, coverSlips } from '@/domain/shelf'
import { boardCloth } from '@/domain/theme'

const KEY_ENTER = 'Enter'
const KEY_SPACE = ' '
const PCT_UNIT = '%'
const PLUS_BADGE = '+1'

export interface NotebookCoverProps {
  readonly board: Board
  readonly index: number
  readonly ready: boolean
  readonly accept: boolean
  readonly bumped: boolean
  readonly bumpKey: number
  readonly onOpen: (boardId: string, el: HTMLElement) => void
}

export interface BlankCoverProps {
  readonly onCreate: () => void
}

export function NotebookCover(props: NotebookCoverProps): ReactElement {
  const { board, index, ready, accept, bumped, bumpKey } = props
  const tone = boardCloth(board.color)
  const slips = coverSlips(board.previewArts)

  const onKey = (ev: KeyboardEvent<HTMLDivElement>): void => {
    if (ev.key === KEY_ENTER || ev.key === KEY_SPACE) {
      ev.preventDefault()
      props.onOpen(board.id, ev.currentTarget)
    }
  }

  return (
    <div
      className="shelf-book"
      role="button"
      tabIndex={0}
      data-book-id={board.id}
      data-ready={ready || undefined}
      data-accept={accept || undefined}
      aria-label={board.name}
      style={{ '--cloth': tone.cloth, '--silk': tone.silk } as CSSProperties}
      onClick={(ev) => {
        props.onOpen(board.id, ev.currentTarget)
      }}
      onKeyDown={onKey}
    >
      <div className="book-pages" aria-hidden="true" />
      <BookFan slips={slips} />
      <CoverLeaf board={board} index={index} bumped={bumped} bumpKey={bumpKey} />
      {bumped ? <b className="book-plus pop-in" key={bumpKey} aria-hidden="true">{PLUS_BADGE}</b> : null}
    </div>
  )
}

export function BlankCover({ onCreate }: BlankCoverProps): ReactElement {
  return (
    <button
      type="button"
      className="shelf-book blank"
      aria-label="New study set"
      title="New study set"
      onClick={onCreate}
    >
      <Plus size={30} strokeWidth={1.3} aria-hidden="true" />
    </button>
  )
}

function BookFan({ slips }: { readonly slips: readonly BoardPeek[] }): ReactElement {
  return (
    <div className="book-fan" aria-hidden="true">
      {slips.map((slip) => (
        <div
          key={slip.id}
          className="book-slip"
          data-content
          style={{ '--c': slip.color } as CSSProperties}
        >
          {slip.title}
        </div>
      ))}
    </div>
  )
}

interface LeafProps {
  readonly board: Board
  readonly index: number
  readonly bumped: boolean
  readonly bumpKey: number
}

function CoverLeaf({ board, index, bumped, bumpKey }: LeafProps): ReactElement {
  const date = coverDate(board.updatedAt)
  return (
    <div className="book-leaf">
      <i className="book-spine" aria-hidden="true" />
      {STITCH_TOPS.map((top) => (
        <i
          key={top}
          className="book-stitch"
          style={{ '--y': `${String(top)}${PCT_UNIT}` } as CSSProperties}
          aria-hidden="true"
        />
      ))}
      <i className="book-ribbon" aria-hidden="true" />
      <h2 className="book-title" data-content>{board.name}</h2>
      <CoverPlate index={index} />
      <div className="book-info">
        <Network className="book-ico" strokeWidth={1.7} aria-hidden="true" />
        <span>{board.nodeCount}</span>
        <FileText className="book-ico book-gap" strokeWidth={1.7} aria-hidden="true" />
        <span className="art-count" data-bump={bumped || undefined} key={bumpKey}>
          {board.artCount}
        </span>
        {date ? <time>{date}</time> : null}
      </div>
    </div>
  )
}
