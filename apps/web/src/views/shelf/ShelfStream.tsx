import { useState } from 'react'
import type { PointerEvent, ReactElement } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { CONFIG_FROM, READ_SCOPE } from '@easy-rss/shared'
import type { Article, Board, ReadScope } from '@easy-rss/shared'
import { FeedToolbar } from '@/components/shelf/FeedToolbar'
import { MagazineCard } from '@/components/shelf/MagazineCard'
import { SetPicker } from '@/components/shelf/SetPicker'
import { boardsForArt } from '@/domain/shelf'
import type { ArtBoards } from '@/domain/shelf'
import {
  runSync,
  setFeed,
  setQuery,
  setScope,
  toggleItemStar,
  useFeeds,
} from '@/store/feed-store'

const SKEL_KEYS: readonly number[] = Object.freeze([1, 2, 3, 4, 5, 6])
const CLEAR_LABEL = 'Clear filters'
const SYNC_LABEL = 'Sync'

interface PickerState {
  readonly articleId: string
  readonly anchor: HTMLButtonElement
}

export interface ShelfStreamProps {
  readonly scope: ReadScope
  readonly feedId: string | null
  readonly boards: readonly Board[]
  readonly artBoards: ArtBoards
  readonly dragArtId: string | null
  readonly onOpenArt: (article: Article) => void
  readonly onCollect: (boardId: string, articleId: string) => void
  readonly onNewSet: (articleId: string) => void
  readonly onRssPanel: () => void
  readonly onCardDown: (ev: PointerEvent<HTMLElement>, articleId: string) => void
}

export function ShelfStream(props: ShelfStreamProps): ReactElement {
  const feeds = useFeeds()
  const [picker, setPicker] = useState<PickerState | null>(null)
  const hasFilter = props.scope !== READ_SCOPE.ALL || props.feedId !== null || feeds.query !== ''
  const onSync = (): void => _syncOrPanel(feeds.config?.from, props.onRssPanel)

  return (
    <div className="shelf-feed">
      <FeedToolbar
        scope={props.scope}
        feeds={feeds.feeds}
        activeFeedId={props.feedId}
        query={feeds.query}
        syncing={feeds.syncing}
        syncErr={feeds.syncErr}
        onScope={setScope}
        onFeed={setFeed}
        onQuery={setQuery}
        onSync={onSync}
      />
      <MagazineGrid
        articles={feeds.articles}
        loading={feeds.loading}
        hasFilter={hasFilter}
        boards={props.boards}
        artBoards={props.artBoards}
        dragArtId={props.dragArtId}
        pickArtId={picker?.articleId ?? null}
        onOpenArt={props.onOpenArt}
        onPickSet={(articleId, anchor) => {
          setPicker((prev) => (prev?.articleId === articleId ? null : { articleId, anchor }))
        }}
        onCardDown={props.onCardDown}
        onClear={() => _clearFilters(props.scope, props.feedId, feeds.query)}
        onSync={onSync}
      />
      <PickerOverlay
        picker={picker}
        boards={props.boards}
        artBoards={props.artBoards}
        onCollect={props.onCollect}
        onNewSet={props.onNewSet}
        onClear={() => setPicker(null)}
      />
    </div>
  )
}

function PickerOverlay({
  picker,
  boards,
  artBoards,
  onCollect,
  onNewSet,
  onClear,
}: {
  readonly picker: PickerState | null
  readonly boards: readonly Board[]
  readonly artBoards: ArtBoards
  readonly onCollect: (boardId: string, articleId: string) => void
  readonly onNewSet: (articleId: string) => void
  readonly onClear: () => void
}): ReactElement | null {
  if (!picker) {
    return null
  }
  const close = (restoreFocus: boolean): void => {
    const anchor = picker.anchor
    onClear()
    if (restoreFocus) {
      anchor.focus({ preventScroll: true })
    }
  }
  return (
    <SetPicker
      anchor={picker.anchor}
      boards={boards}
      boundIds={new Set(artBoards[picker.articleId] ?? [])}
      onPick={(boardId) => {
        close(false)
        onCollect(boardId, picker.articleId)
      }}
      onNew={() => {
        const artId = picker.articleId
        close(false)
        onNewSet(artId)
      }}
      onClose={close}
    />
  )
}

interface GridProps {
  readonly articles: readonly Article[]
  readonly loading: boolean
  readonly hasFilter: boolean
  readonly boards: readonly Board[]
  readonly artBoards: ArtBoards
  readonly dragArtId: string | null
  readonly pickArtId: string | null
  readonly onOpenArt: (article: Article) => void
  readonly onPickSet: (articleId: string, anchor: HTMLButtonElement) => void
  readonly onCardDown: (ev: PointerEvent<HTMLElement>, articleId: string) => void
  readonly onClear: () => void
  readonly onSync: () => void
}

function MagazineGrid(props: GridProps): ReactElement {
  if (props.loading && props.articles.length === 0) {
    return (
      <div className="mag-grid" aria-hidden="true">
        {SKEL_KEYS.map((key) => (
          <div key={key} className="mag-skel" />
        ))}
      </div>
    )
  }
  if (props.articles.length === 0) {
    return <EmptyGrid hasFilter={props.hasFilter} onClear={props.onClear} onSync={props.onSync} />
  }
  return (
    <div className="mag-grid">
      {props.articles.map((article) => (
        <MagazineCard
          key={article.id}
          article={article}
          sets={boardsForArt(props.artBoards, article.id, props.boards)}
          dragging={props.dragArtId === article.id}
          picking={props.pickArtId === article.id}
          onOpen={props.onOpenArt}
          onStar={(item) => {
            void toggleItemStar(item)
          }}
          onPickSet={props.onPickSet}
          onPointerDown={props.onCardDown}
        />
      ))}
    </div>
  )
}

function EmptyGrid({
  hasFilter,
  onClear,
  onSync,
}: {
  readonly hasFilter: boolean
  readonly onClear: () => void
  readonly onSync: () => void
}): ReactElement {
  const label = hasFilter ? CLEAR_LABEL : SYNC_LABEL
  return (
    <div className="mag-grid">
      <div className="mag-empty">
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={hasFilter ? onClear : onSync}
        >
          {hasFilter ? (
            <X size={22} strokeWidth={1.7} aria-hidden="true" />
          ) : (
            <RefreshCw size={22} strokeWidth={1.7} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  )
}

function _syncOrPanel(
  from: typeof CONFIG_FROM[keyof typeof CONFIG_FROM] | undefined,
  onRssPanel: () => void,
): void {
  if (from === CONFIG_FROM.NONE) {
    onRssPanel()
    return
  }
  void runSync()
}

function _clearFilters(scope: ReadScope, feedId: string | null, query: string): void {
  if (scope !== READ_SCOPE.ALL) {
    setScope(READ_SCOPE.ALL)
  }
  if (feedId !== null) {
    setFeed(null)
  }
  if (query !== '') {
    setQuery('')
  }
}
