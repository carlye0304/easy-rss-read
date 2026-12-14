import type { ReactElement } from 'react'
import { Search, X } from 'lucide-react'

export interface SearchBoxProps {
  readonly query: string
  readonly onQuery: (next: string) => void
}

const STROKE = 1.75

// 即时搜索栏：纯放大镜图标与清除按钮，不放占位说明词
export function SearchBox({ query, onQuery }: SearchBoxProps): ReactElement {
  return (
    <label className="search-box">
      <Search size={15} strokeWidth={STROKE} />
      <input
        type="search"
        value={query}
        aria-label="Search articles"
        onChange={(ev) => {
          onQuery(ev.target.value)
        }}
      />
      {query ? (
        <button
          type="button"
          className="search-clear"
          aria-label="Clear search"
          onClick={() => {
            onQuery('')
          }}
        >
          <X size={14} strokeWidth={STROKE} />
        </button>
      ) : null}
    </label>
  )
}
