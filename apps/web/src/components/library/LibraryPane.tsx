import type { ReactElement } from 'react'
import { Check } from 'lucide-react'
import type { Article, Feed } from '@easy-rss/shared'
import { ArticleRow } from '@/components/library/ArticleRow'
import { FeedStamps } from '@/components/library/FeedStamps'
import { SearchBox } from '@/components/library/SearchBox'

export interface LibraryPaneProps {
  readonly feeds: readonly Feed[]
  readonly articles: readonly Article[]
  readonly activeFeedId: string | null
  readonly activeArtId: string | null
  readonly query: string
  readonly loading: boolean
  readonly syncErr: boolean
  readonly now: number
  readonly onFeed: (feedId: string | null) => void
  readonly onQuery: (next: string) => void
  readonly onOpen: (articleId: string) => void
  readonly onRead: (article: Article) => void
  readonly onStar: (article: Article) => void
}

const SKEL_LOAD = [1, 2, 3, 4, 5, 6]
const SKEL_IDLE = [1, 2, 3]

export function LibraryPane(props: LibraryPaneProps): ReactElement {
  return (
    <aside className="library" aria-label="Library">
      {props.feeds.length > 0 ? (
        <FeedStamps
          feeds={props.feeds}
          activeId={props.activeFeedId}
          onSelect={props.onFeed}
        />
      ) : null}
      <SearchBox query={props.query} onQuery={props.onQuery} />
      <div className="article-list">
        <ArticleStream
          articles={props.articles}
          activeArtId={props.activeArtId}
          loading={props.loading}
          syncErr={props.syncErr}
          now={props.now}
          onOpen={props.onOpen}
          onRead={props.onRead}
          onStar={props.onStar}
        />
      </div>
    </aside>
  )
}

interface StreamProps {
  readonly articles: readonly Article[]
  readonly activeArtId: string | null
  readonly loading: boolean
  readonly syncErr: boolean
  readonly now: number
  readonly onOpen: (articleId: string) => void
  readonly onRead: (article: Article) => void
  readonly onStar: (article: Article) => void
}

function ArticleStream(props: StreamProps): ReactElement {
  if (props.loading) {
    return <SkeletonRows items={SKEL_LOAD} moving />
  }
  if (props.articles.length > 0) {
    return (
      <>
        {props.articles.map((article) => (
          <ArticleRow
            key={article.id}
            article={article}
            current={article.id === props.activeArtId}
            now={props.now}
            onOpen={props.onOpen}
            onRead={props.onRead}
            onStar={props.onStar}
          />
        ))}
      </>
    )
  }
  if (props.syncErr) {
    return <SkeletonRows items={SKEL_IDLE} moving={false} />
  }
  return (
    <div className="library-done" aria-label="All caught up">
      <span className="done-ring">
        <Check size={22} strokeWidth={1.75} />
      </span>
    </div>
  )
}

function SkeletonRows({
  items,
  moving,
}: {
  readonly items: readonly number[]
  readonly moving: boolean
}): ReactElement {
  return (
    <div className="skeleton-list" data-moving={moving || undefined} aria-hidden="true">
      {items.map((key) => (
        <div key={key} className="skeleton-row">
          <span className="skeleton-meta" />
          <span className="skeleton-line" />
          <span className="skeleton-line short" />
        </div>
      ))}
    </div>
  )
}
