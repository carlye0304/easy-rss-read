import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactElement,
} from 'react'
import { FolderPlus, Star } from 'lucide-react'
import type { Article, Board } from '@easy-rss/shared'
import { ProgressArc } from '@/components/shelf/ProgressArc'
import { readMins } from '@/domain/format'
import { artPct, feedInitial } from '@/domain/shelf'
import { boardCloth } from '@/domain/theme'

const KEY_ENTER = 'Enter'
const KEY_SPACE = ' '
const FILL_CUR = 'currentColor'
const FILL_NONE = 'none'
const PCT_UNIT = '%'

export interface MagazineCardProps {
  readonly article: Article
  readonly sets: readonly Board[]
  readonly dragging: boolean
  readonly picking: boolean
  readonly onOpen: (article: Article) => void
  readonly onStar: (article: Article) => void
  readonly onPickSet: (articleId: string, anchor: HTMLButtonElement) => void
  readonly onPointerDown: (ev: PointerEvent<HTMLElement>, articleId: string) => void
}

export function MagazineCard(props: MagazineCardProps): ReactElement {
  const { article, sets, dragging, picking } = props
  const pct = artPct(article.read)

  const onKey = (ev: KeyboardEvent<HTMLElement>): void => {
    if (ev.target !== ev.currentTarget) {
      return
    }
    if (ev.key === KEY_ENTER || ev.key === KEY_SPACE) {
      ev.preventDefault()
      props.onOpen(article)
    }
  }

  return (
    <article
      className="mag-card"
      tabIndex={0}
      role="button"
      aria-label={article.title}
      data-art-id={article.id}
      data-dragging={dragging || undefined}
      style={{ '--c': article.color } as CSSProperties}
      onPointerDown={(ev) => {
        props.onPointerDown(ev, article.id)
      }}
      onClick={() => {
        props.onOpen(article)
      }}
      onKeyDown={onKey}
    >
      <CardHead article={article} onStar={props.onStar} />
      <h2 className="mag-title" data-content>{article.title}</h2>
      {article.summary ? <p className="mag-dek" data-content>{article.summary}</p> : null}
      <CardFoot
        articleId={article.id}
        readMins={article.readMins}
        pct={pct}
        sets={sets}
        picking={picking}
        onPickSet={props.onPickSet}
      />
    </article>
  )
}

function CardHead({
  article,
  onStar,
}: {
  readonly article: Article
  readonly onStar: (article: Article) => void
}): ReactElement {
  return (
    <div className="mag-source">
      <span className="mag-feed" data-content>
        <i className="mag-initial" aria-hidden="true">
          {feedInitial(article.feedTitle)}
        </i>
        <span>{article.feedTitle}</span>
      </span>
      <button
        type="button"
        className="mag-star"
        aria-label="Star"
        title="Star"
        aria-pressed={article.starred}
        onClick={(ev) => {
          ev.stopPropagation()
          onStar(article)
        }}
      >
        <Star
          size={17}
          strokeWidth={1.7}
          fill={article.starred ? FILL_CUR : FILL_NONE}
          aria-hidden="true"
        />
      </button>
    </div>
  )
}

interface FootProps {
  readonly articleId: string
  readonly readMins: number
  readonly pct: number
  readonly sets: readonly Board[]
  readonly picking: boolean
  readonly onPickSet: (articleId: string, anchor: HTMLButtonElement) => void
}

function CardFoot(props: FootProps): ReactElement {
  return (
    <div className="mag-foot">
      <span className="mag-prog" aria-label={`${String(props.pct)}${PCT_UNIT}`}>
        <ProgressArc pct={props.pct} className="mag-arc" />
      </span>
      <span>{readMins(props.readMins)}</span>
      {props.sets.map((board) => (
        <i
          key={board.id}
          className="mag-chip"
          title={board.name}
          style={{ '--c': boardCloth(board.color).cloth } as CSSProperties}
          aria-hidden="true"
        />
      ))}
      <button
        type="button"
        className="mag-folder"
        aria-label="Add to study set"
        title="Add to study set"
        aria-expanded={props.picking}
        onClick={(ev) => {
          ev.stopPropagation()
          props.onPickSet(props.articleId, ev.currentTarget)
        }}
      >
        <FolderPlus size={19} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </div>
  )
}
