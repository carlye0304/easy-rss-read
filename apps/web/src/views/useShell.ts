import { useEffect, useState } from 'react'
import { ROOM } from '@/domain/route'
import type { Room } from '@/domain/route'
import { isDarkTheme, resolveTheme } from '@/domain/theme'
import type { ThemeKey } from '@/domain/theme'
import {
  PANEL,
  closePanel,
  exitFocus,
  initRoute,
  loadPrefs,
  openSettings,
  runUndo,
  setPanel,
  setPrefs,
  setRoom,
  useApp,
} from '@/store/app-store'
import type { AppSnap } from '@/store/app-store'
import { loadBoards } from '@/store/board-store'
import { bootFeeds, runSync, submitConfig, useFeeds } from '@/store/feed-store'
import type { FeedSnap } from '@/store/feed-store'
import { useReader } from '@/store/reader-store'
import type { ReaderSnap } from '@/store/reader-store'
import { loadReview, useReview } from '@/store/review-store'
import type { ReviewSnap } from '@/store/review-store'
import { isNativeShell } from '@/util/platform'
import { useGlobalKeys } from '@/views/useKeys'

const MOBILE_MAX = 767
const SYNC_POLL_MS = 300_000
const DARK_QUERY = '(prefers-color-scheme: dark)'
const EVT_RESIZE = 'resize'
const EVT_VIS = 'visibilitychange'
const EVT_CHANGE = 'change'
const EVT_FS = 'fullscreenchange'
const PROP_SIZE = '--size'
const PROP_MEASURE = '--measure'
const THEME_QUERY_KEY = 'theme'
const TONE_DARK = 'dark'
const TONE_LIGHT = 'light'
const PREVIEW_THEMES: ReadonlySet<ThemeKey> = new Set([
  'paper',
  'light',
  'sepia',
  'dark',
  'slate',
  'midnight',
  'obsidian',
  'forest',
])

export interface ShellModel {
  readonly app: AppSnap
  readonly feeds: FeedSnap
  readonly reader: ReaderSnap
  readonly review: ReviewSnap
  readonly isNative: boolean
  readonly isMobile: boolean
  readonly keysOpen: boolean
  readonly setKeysOpen: (open: boolean) => void
  readonly onSelectRoom: (room: Room) => void
}

export function useShell(): ShellModel {
  const app = useApp()
  const feeds = useFeeds()
  const reader = useReader()
  const review = useReview()
  const width = _useWindowWidth()
  const [keysOpen, setKeysOpen] = useState(false)

  _useBootEffect()
  _useFocusEffect(app.focusMode)
  _useThemeEffect(app.prefs.theme, app.prefs.font, app.prefs.fontSize, app.prefs.readerWidth)
  useGlobalKeys(keysOpen, setKeysOpen)

  return {
    app,
    feeds,
    reader,
    review,
    isNative: isNativeShell(),
    isMobile: width <= MOBILE_MAX,
    keysOpen,
    setKeysOpen,
    onSelectRoom: setRoom,
  }
}

export const shellAct = Object.freeze({
  closePanel,
  toggleType: () => {
    setPanel(PANEL.TYPE)
  },
  setPrefs,
  submitConfig,
  runUndo,
  openSettings,
  isShelf: (room: Room) => room === ROOM.SHELF,
  isReview: (room: Room) => room === ROOM.REVIEW,
  isSettings: (room: Room) => room === ROOM.SETTINGS,
  isTypeOpen: (panel: AppSnap['panel']) => panel === PANEL.TYPE,
})

function _useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = (): void => {
      setWidth(window.innerWidth)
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
    const onFs = (): void => {
      if (!document.fullscreenElement) {
        exitFocus()
      }
    }
    document.addEventListener(EVT_VIS, onVis)
    document.addEventListener(EVT_FS, onFs)
    return () => {
      stopRoute()
      clearInterval(timer)
      document.removeEventListener(EVT_VIS, onVis)
      document.removeEventListener(EVT_FS, onFs)
    }
  }, [])
}

function _useThemeEffect(
  theme: AppSnap['prefs']['theme'],
  font: AppSnap['prefs']['font'],
  fontSize: number,
  readerWidth: number,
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
    const preview = new URLSearchParams(window.location.search).get(THEME_QUERY_KEY)
    const active = preview && PREVIEW_THEMES.has(preview as ThemeKey)
      ? (preview as ThemeKey)
      : resolveTheme(theme, sysDark)
    root.dataset.theme = active
    root.dataset.tone = isDarkTheme(active) ? TONE_DARK : TONE_LIGHT
    root.dataset.font = font
    root.style.setProperty(PROP_SIZE, `${String(fontSize)}px`)
    root.style.setProperty(PROP_MEASURE, `${String(readerWidth)}px`)
  }, [theme, font, fontSize, readerWidth, sysDark])
}

function _useFocusEffect(focusMode: boolean): void {
  useEffect(() => {
    if (focusMode && !document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => undefined)
      return
    }
    if (!focusMode && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined)
    }
  }, [focusMode])
}
