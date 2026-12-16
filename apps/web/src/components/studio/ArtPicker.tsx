import { useMemo, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { Check, Search, X } from 'lucide-react'
import type { Article } from '@easy-rss/shared'

export interface ArtPickerProps {
  readonly articles: readonly Article[]
  readonly boundIds: ReadonlySet<string>
  readonly onPick: (articleId: string, alreadyBound: boolean) => void
  readonly onClose: () => void
}

const MAX_ITEMS = 60
const PROP_C = '--c'
const STROKE = 1.75

// 标签带右侧 `+` 呼出的轻文章选择器：支持即时过滤，已收入行带实心勾
export function ArtPicker({
  articles,
  boundIds,
  onPick,
  onClose,
}: ArtPickerProps): ReactElement {
  const [query, setQuery] = useState('')
  const items = useMemo(() => _filterArts(articles, query), [articles, query])
  return (
    <>
      <div className="pop-backdrop" onClick={onClose} />
      <div className="pop picker art-pop" role="dialog" aria-label="Add article">
        <PickerSearch query={query} onQuery={setQuery} />
        <div className="picker-list">
          {items.map((art) => {
            const bound = boundIds.has(art.id)
            return (
              <button
                key={art.id}
                type="button"
                aria-label={art.title}
                title={art.title}
                aria-pressed={bound}
                onClick={() => { onPick(art.id, bound) }}
              >
                <i className="dot" style={_dotStyle(art.color)} aria-hidden="true" />
                <span data-content="title">{art.title}</span>
                {bound ? <Check size={15} strokeWidth={2} aria-hidden="true" /> : null}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

function PickerSearch({
  query,
  onQuery,
}: {
  readonly query: string
  readonly onQuery: (next: string) => void
}): ReactElement {
  return (
    <label className="picker-search">
      <Search size={15} strokeWidth={STROKE} aria-hidden="true" />
      <input
        type="search"
        value={query}
        autoFocus
        aria-label="Search articles"
        onChange={(ev) => { onQuery(ev.target.value) }}
      />
      {query ? (
        <button
          type="button"
          className="picker-clear"
          aria-label="Clear search"
          onClick={() => { onQuery('') }}
        >
          <X size={14} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      ) : null}
    </label>
  )
}

function _filterArts(articles: readonly Article[], raw: string): readonly Article[] {
  const needle = raw.trim().toLowerCase()
  if (!needle) {
    return articles.slice(0, MAX_ITEMS)
  }
  return articles
    .filter((item) => (
      item.title.toLowerCase().includes(needle)
      || item.feedTitle.toLowerCase().includes(needle)
    ))
    .slice(0, MAX_ITEMS)
}

function _dotStyle(color: string): CSSProperties {
  const style: CSSProperties & Record<string, string> = {
    [PROP_C]: color,
  }
  return style
}
