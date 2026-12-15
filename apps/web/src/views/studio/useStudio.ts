import { useMemo, useRef, useState } from 'react'
import type { BoardArt } from '@easy-rss/shared'
import {
  DETENT,
  SPLIT_DEF,
  clampSplit,
  nextDetent,
  snapDetent,
} from '@/domain/studio/split'
import type { Detent } from '@/domain/studio/split'
import {
  PANEL,
  openShelf,
  setPanel,
  setStudioArt,
  useApp,
} from '@/store/app-store'
import type { AppSnap } from '@/store/app-store'
import { useBoard } from '@/store/board-store'
import type { BoardSnap } from '@/store/board-store'
import { useFeeds } from '@/store/feed-store'
import type { FeedSnap } from '@/store/feed-store'
import { toggleArtStar, toggleBilingual, toggleClean, useReader } from '@/store/reader-store'
import type { ReaderSnap } from '@/store/reader-store'
import { readSplit, writeSplit } from '@/util/split-pref'
import {
  collectTabArt,
  createStudySet,
  orderBoardArts,
  removeTabArt,
  swapTabIds,
  switchStudySet,
  useStudioSync,
} from '@/views/studio/studio-sync'

const RESET_MS = 300

export interface StudioModel {
  readonly app: AppSnap
  readonly board: BoardSnap
  readonly feeds: FeedSnap
  readonly reader: ReaderSnap
  readonly articles: readonly BoardArt[]
  readonly boundIds: ReadonlySet<string>
  readonly split: number
  readonly resetting: boolean
  readonly pickerOpen: boolean
  readonly detent: Detent
  readonly dragPx: number | null
  readonly setPickerOpen: (open: boolean) => void
  readonly setDetent: (next: Detent) => void
  readonly setDragPx: (px: number | null) => void
  readonly onSplit: (next: number, animated: boolean) => void
  readonly onSelectTab: (articleId: string) => void
  readonly onDropTab: (articleId: string) => void
  readonly onReorderTab: (fromId: string, toId: string) => void
  readonly onPickArt: (articleId: string, alreadyBound: boolean) => void
  readonly onSwitchBoard: (boardId: string) => void
  readonly onNewBoard: () => void
  readonly onCycleDetent: () => void
  readonly onSnapDetent: (heightPx: number, stageHeight: number) => void
}

interface SplitState {
  readonly split: number
  readonly resetting: boolean
  readonly onSplit: (next: number, animated: boolean) => void
}

export function useStudio(): StudioModel {
  const app = useApp()
  const board = useBoard()
  const feeds = useFeeds()
  const reader = useReader()
  const splitBox = _useSplitState()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [detent, setDetent] = useState<Detent>(DETENT.PEEK)
  const [dragPx, setDragPx] = useState<number | null>(null)
  const tabs = _useTabs(board, app, feeds, setPickerOpen)

  useStudioSync({
    routeBoardId: app.route.boardId,
    routeArtId: app.route.articleId,
    routeSid: app.route.sid,
    routeView: app.route.view,
    viewBoardId: tabs.bid,
    articles: tabs.articles,
    fallbackArtId: feeds.articles[0]?.id ?? null,
    enrolledRef: tabs.enrolledRef,
    setDetent,
  })

  return {
    app,
    board,
    feeds,
    reader,
    articles: tabs.articles,
    boundIds: tabs.boundIds,
    ...splitBox,
    pickerOpen,
    detent,
    dragPx,
    setPickerOpen,
    setDetent,
    setDragPx,
    onSelectTab: setStudioArt,
    onDropTab: tabs.onDropTab,
    onReorderTab: tabs.onReorderTab,
    onPickArt: tabs.onPickArt,
    onSwitchBoard: switchStudySet,
    onNewBoard: () => { createStudySet(app.route.articleId) },
    onCycleDetent: () => { setDetent((cur) => nextDetent(cur)) },
    onSnapDetent: (h, stageH) => { setDetent(snapDetent(h, stageH)) },
  }
}

export const studioAct = Object.freeze({
  openShelf,
  toggleClean: () => { void toggleClean() },
  toggleBilingual,
  toggleStar: () => { void toggleArtStar() },
  toggleType: () => { setPanel(PANEL.TYPE) },
  isTypeOpen: (panel: AppSnap['panel']) => panel === PANEL.TYPE,
})

interface TabBox {
  readonly bid: string | null
  readonly articles: readonly BoardArt[]
  readonly boundIds: ReadonlySet<string>
  readonly enrolledRef: { current: Set<string> }
  readonly onDropTab: (artId: string) => void
  readonly onReorderTab: (fromId: string, toId: string) => void
  readonly onPickArt: (artId: string, bound: boolean) => void
}

function _useTabs(
  board: BoardSnap,
  app: AppSnap,
  _feeds: FeedSnap,
  setPickerOpen: (open: boolean) => void,
): TabBox {
  const [orders, setOrders] = useState<Readonly<Record<string, readonly string[]>>>({})
  const enrolledRef = useRef<Set<string>>(new Set())
  const bid = board.view?.board.id ?? null
  const articles = useMemo(
    () => orderBoardArts(board.view?.articles ?? [], bid ? orders[bid] : undefined),
    [board.view?.articles, bid, orders],
  )
  const boundIds = useMemo(() => new Set(articles.map((item) => item.id)), [articles])
  const onDropTab = (artId: string): void => {
    removeTabArt({
      boardId: bid,
      articles,
      artId,
      activeArtId: app.route.articleId,
      enrolledRef,
    })
  }
  const onReorderTab = (fromId: string, toId: string): void => {
    _reorderBoard(bid, articles, fromId, toId, setOrders)
  }
  const onPickArt = (artId: string, bound: boolean): void => {
    setPickerOpen(false)
    collectTabArt(bid, artId, bound, enrolledRef)
  }
  return {
    bid,
    articles,
    boundIds,
    enrolledRef,
    onDropTab,
    onReorderTab,
    onPickArt,
  }
}

function _useSplitState(): SplitState {
  const [split, setSplit] = useState(() => clampSplit(readSplit() ?? SPLIT_DEF))
  const [resetting, setResetting] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const onSplit = (next: number, animated: boolean): void => {
    clearTimeout(timerRef.current)
    setResetting(animated)
    setSplit(next)
    writeSplit(next)
    if (animated) {
      timerRef.current = setTimeout(() => { setResetting(false) }, RESET_MS)
    }
  }
  return { split, resetting, onSplit }
}

function _reorderBoard(
  boardId: string | null,
  articles: readonly BoardArt[],
  fromId: string,
  toId: string,
  setOrders: React.Dispatch<React.SetStateAction<Readonly<Record<string, readonly string[]>>>>,
): void {
  if (!boardId) {
    return
  }
  const next = swapTabIds(articles.map((item) => item.id), fromId, toId)
  setOrders((prev) => ({ ...prev, [boardId]: next }))
}
