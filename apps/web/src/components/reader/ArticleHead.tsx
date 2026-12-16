import type { ReactElement } from 'react'
import type { ArtDetail } from '@easy-rss/shared'
import { readMins, relTime } from '@/domain/format'

export interface ArticleHeadProps {
  readonly detail: ArtDetail
  readonly now: number
}

const SEP_DOT = '·'

export function ArticleHead({ detail, now }: ArticleHeadProps): ReactElement {
  const source = detail.feedTitle || detail.author || _hostOf(detail.url)
  return (
    <header className="art-head">
      <div className="byline">
        <i className="feed-dot" style={{ background: detail.color }} aria-hidden="true" />
        <span data-content="feed">{source}</span>
        <span className="byline-sep" aria-hidden="true">{SEP_DOT}</span>
        <span className="byline-mins">{readMins(detail.readMins)}</span>
      </div>
      <h1 className="art-title" data-content="title">{detail.title}</h1>
      <div className="art-date">
        {detail.author ? <span data-content="author">{detail.author}</span> : null}
        <time>{relTime(detail.pubAt, now)}</time>
      </div>
    </header>
  )
}

function _hostOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
