import { useEffect, useState } from 'react'
import { CONFIG_FROM, VIEW_MODE } from '@easy-rss/shared'
import type { ConfigFrom } from '@easy-rss/shared'
import { resolveTheme } from '@/domain/theme'
import {
  closePanel,
  initRoute,
  loadPrefs,
  openArticle,
  PANEL,
  runUndo,
  setMode,
  setPanel,
  setPrefs,
  setSide,
  toggleDock,
  toggleSide,
  useApp,
} from '@/store/app-store'
import type { AppSnap } from '@/store/app-store'
import { loadBoards, useBoard } from '@/store/board-store'
import type { BoardSnap } from '@/store/board-store'
import {
  bootFeeds,
  runSync,
  setFeed,
  setQuery,
  setScope,
  submitConfig,
  toggleItemRead,
  toggleItemStar,
  useFeeds,
} from '@/store/feed-store'
import type { FeedSnap } from '@/store/feed-store'
import {
  toggleArtStar,
  toggleBilingual,
  toggleClean,
  useReader,
} from '@/store/reader-store'
import type { ReaderSnap } from '@/store/reader-store'
import { loadReview, useReview } from '@/store/review-store'
import type { ReviewSnap } from '@/store/review-store'
import { isNativeShell } from '@/util/platform'
import { useGlobalKeys } from '@/views/useKeys'

const MOBILE_MAX = 767
const TABLET_MAX = 1199
const SYNC_POLL_MS = 300_000
const DARK_QUERY = '(prefers-color-scheme: dark)'
const EVT_RESIZE = 'resize'
const EVT_VIS = 'visibilitychange'
const EVT_CHANGE = 'change'
const PROP_SIZE = '--size'
const BASE_HUE = 'yellow'

export interface ShellModel {
  readonly app: AppSnap
  readonly feeds: FeedSnap
  readonly reader: ReaderSnap
  readonly review: ReviewSnap
  readonly board: BoardSnap
  readonly isNative: boolean
  readonly isMobile: boolean
  readonly isTablet: boolean
  readonly scrollDown: boolean
  readonly keysOpen: boolean
  readonly boardHue: string
  readonly setScrollDown: (down: boolean) => void
  readonly setKeysOpen: (open: boolean) => void
  readonly onSelectMode: (mode: AppSnap['route']['mode']) => void
  readonly onPickArt: (articleId: string) => void
  readonly onSyncPress: () => void
}

export function useShell(): ShellModel {
  const app = useApp()
  const feeds = useFeeds()
  const reader = useReader()
  const review = useReview()
  const board = useBoard()
  const width = _useWindowWidth()
  const [scrollDown, setScrollDown] = useState(false)
  const [keysOpen, setKeysOpen] = useState(false)

  _useBootEffect()
  _useThemeEffect(app.prefs.theme, app.prefs.font, app.prefs.fontSize)
  useGlobalKeys(keysOpen, setKeysOpen)

  const isMobile = width <= MOBILE_MAX
  const isTablet = width > MOBILE_MAX && width <= TABLET_MAX

  return {
    app,
    feeds,
    reader,
    review,
    board,
    isNative: isNativeShell(),
    isMobile,
    isTablet,
    scrollDown,
    keysOpen,
    boardHue: board.board?.color ?? BASE_HUE,
    setScrollDown,
    setKeysOpen,
    onSelectMode: (mode) => {
      setScrollDown(false)
      setMode(mode)
    },
    onPickArt: (id) => {
      _pickArt(id, isTablet, setScrollDown)
    },
    onSyncPress: () => {
      _pressSync(feeds.config?.from)
    },
  }
}

export const shellAct = Object.freeze({
  closePanel,
  openBack: () => {
    openArticle(null)
  },
  toggleSide,
  toggleDock,
  toggleType: () => {
    setPanel(PANEL.TYPE)
  },
  setScope,
  setFeed,
  setQuery,
  setPrefs,
  submitConfig,
  toggleClean: () => {
    void toggleClean()
  },
  toggleBilingual,
  toggleArtStar: () => {
    void toggleArtStar()
  },
  toggleItemRead: (item: Parameters<typeof toggleItemRead>[0]) => {
    void toggleItemRead(item)
  },
  toggleItemStar: (item: Parameters<typeof toggleItemStar>[0]) => {
    void toggleItemStar(item)
  },
  runUndo,
  isRead: (mode: AppSnap['route']['mode']) => mode === VIEW_MODE.READ,
  isReview: (mode: AppSnap['route']['mode']) => mode === VIEW_MODE.REVIEW,
  isTypeOpen: (panel: AppSnap['panel']) => panel === PANEL.TYPE,
})

function _pickArt(
  articleId: string,
  isTablet: boolean,
  setScrollDown: (down: boolean) => void,
): void {
  setScrollDown(false)
  openArticle(articleId)
  if (isTablet) {
    setSide(false)
  }
}

function _pressSync(from: ConfigFrom | undefined): void {
  if (from === CONFIG_FROM.NONE) {
    setPanel(PANEL.TYPE)
    return
  }
  void runSync()
}

function _useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    let wasDesktop = window.innerWidth > TABLET_MAX
    const onResize = (): void => {
      const next = window.innerWidth
      if (wasDesktop && next <= TABLET_MAX) {
        setSide(false)
      }
      wasDesktop = next > TABLET_MAX
      setWidth(next)
    }
    window.addEventListener(EVT_RESIZE, onResize)
    return () => {
      window.removeEventListener(EVT_RESIZE, onResize)
    }
  }, [])
  return width
}

function _useBootEffect(): void {
  useEffect(() => {
    const stopRoute = initRoute()
    void (async () => {
      await loadPrefs()
      if (window.innerWidth <= TABLET_MAX) {
        setSide(false)
      }
      await Promise.all([
        bootFeeds(),
        loadReview().catch(() => undefined),
        loadBoards().catch(() => undefined),
      ])
    })()
    const timer = setInterval(() => {
      void runSync()
    }, SYNC_POLL_MS)
    const onVis = (): void => {
      if (!document.hidden) {
        void runSync()
      }
    }
    document.addEventListener(EVT_VIS, onVis)
    return () => {
      stopRoute()
      clearInterval(timer)
      document.removeEventListener(EVT_VIS, onVis)
    }
  }, [])
}

function _useThemeEffect(
  theme: AppSnap['prefs']['theme'],
  font: AppSnap['prefs']['font'],
  fontSize: number,
): void {
  const [sysDark, setSysDark] = useState(() => window.matchMedia(DARK_QUERY).matches)

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY)
    const onChange = (ev: MediaQueryListEvent): void => {
      setSysDark(ev.matches)
    }
    media.addEventListener(EVT_CHANGE, onChange)
    return () => {
      media.removeEventListener(EVT_CHANGE, onChange)
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolveTheme(theme, sysDark)
    root.dataset.font = font
    root.style.setProperty(PROP_SIZE, `${String(fontSize)}px`)
  }, [theme, font, fontSize, sysDark])
}
