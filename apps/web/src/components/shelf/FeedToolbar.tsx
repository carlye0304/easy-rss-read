import type { CSSProperties, ReactElement } from 'react'
import {
  Circle,
  CircleDot,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react'
import { READ_SCOPE } from '@easy-rss/shared'
import type { Feed, ReadScope } from '@easy-rss/shared'
import { scopeSlot } from '@/domain/shelf'

const STROKE = 1.7
const SPIN_CLS = 'spin'

interface ScopeSlot {
  readonly scope: ReadScope
  readonly label: string
  readonly Icon: typeof CircleDot
}

const SCOPE_SLOTS: readonly ScopeSlot[] = Object.freeze([
  { scope: READ_SCOPE.UNREAD, label: 'Unread', Icon: CircleDot },
  { scope: READ_SCOPE.ALL, label: 'All', Icon: Circle },
  { scope: READ_SCOPE.STARRED, label: 'Starred', Icon: Star },
])

export interface FeedToolbarProps {
  readonly scope: ReadScope
  readonly feeds: readonly Feed[]
  readonly activeFeedId: string | null
  readonly query: string
  readonly syncing: boolean
  readonly syncErr: boolean
  readonly onScope: (scope: ReadScope) => void
  readonly onFeed: (feedId: string | null) => void
  readonly onQuery: (query: string) => void
  readonly onSync: () => void
}

export function FeedToolbar(props: FeedToolbarProps): ReactElement {
  return (
    <div className="shelf-filters">
      <div className="filters-left">
        <ScopeSwitch scope={props.scope} onScope={props.onScope} />
        <ShelfSearch query={props.query} onQuery={props.onQuery} />
      </div>
      <div className="filters-right">
        {props.feeds.length > 0 ? (
          <SourceDots
            feeds={props.feeds}
            activeId={props.activeFeedId}
            onFeed={props.onFeed}
          />
        ) : null}
        <button
          type="button"
          className="shelf-sync"
          aria-label="Sync"
          title="Sync"
          onClick={props.onSync}
        >
          <RefreshCw
            size={17}
            strokeWidth={STROKE}
            className={props.syncing ? SPIN_CLS : undefined}
            aria-hidden="true"
          />
          {props.syncErr ? <span className="danger-dot" aria-hidden="true" /> : null}
        </button>
      </div>
    </div>
  )
}

function ScopeSwitch({
  scope,
  onScope,
}: {
  readonly scope: ReadScope
  readonly onScope: (scope: ReadScope) => void
}): ReactElement {
  const index = scopeSlot(scope)
  return (
    <div
      className="shelf-seg"
      role="group"
      aria-label="Filter"
      style={{ '--index': index } as CSSProperties}
    >
      <i className="shelf-slider" aria-hidden="true" />
      {SCOPE_SLOTS.map(({ scope: slot, label, Icon }) => (
        <button
          key={slot}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={slot === scope}
          onClick={() => {
            onScope(slot)
          }}
        >
          <Icon size={18} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

function ShelfSearch({
  query,
  onQuery,
}: {
  readonly query: string
  readonly onQuery: (next: string) => void
}): ReactElement {
  return (
    <label className="shelf-search" data-filled={Boolean(query) || undefined}>
      <Search size={15} strokeWidth={STROKE} aria-hidden="true" />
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
          className="shelf-clear"
          aria-label="Clear search"
          title="Clear search"
          onClick={() => {
            onQuery('')
          }}
        >
          <X size={14} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      ) : null}
    </label>
  )
}

function SourceDots({
  feeds,
  activeId,
  onFeed,
}: {
  readonly feeds: readonly Feed[]
  readonly activeId: string | null
  readonly onFeed: (feedId: string | null) => void
}): ReactElement {
  return (
    <div className="shelf-sources" role="group" aria-label="Sources">
      {feeds.map((feed) => (
        <button
          key={feed.id}
          type="button"
          aria-label={feed.title}
          title={feed.title}
          aria-pressed={feed.id === activeId}
          onClick={() => {
            onFeed(feed.id)
          }}
        >
          <i
            className="shelf-dot"
            style={{ '--c': feed.color } as CSSProperties}
            aria-hidden="true"
          />
        </button>
      ))}
    </div>
  )
}
