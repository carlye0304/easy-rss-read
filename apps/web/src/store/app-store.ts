import { FONT_FACE, PREFS_BASE, READ_SCOPE, THEME_MODE, VIEW_MODE } from '@easy-rss/shared'
import type { PrefsEdit, UserPrefs, ViewMode } from '@easy-rss/shared'
import { fetchPrefs, patchPrefs } from '@/api/prefs'
import { ROOT_ROUTE, formatRoute, parseRoute } from '@/domain/route'
import type { Route } from '@/domain/route'
import { onPathPop, pushPath, readPath } from '@/util/history'
import { createStore, useStore } from '@/store/core'

const UNDO_MS = 4000

export const PANEL = Object.freeze({
  NONE: 'none',
  TYPE: 'type',
  RSS: 'rss',
  BOARDS: 'boards',
} as const)

export type Panel = (typeof PANEL)[keyof typeof PANEL]

export interface UndoItem {
  readonly id: number
  readonly run: () => void
}

export interface SourceRef {
  readonly articleId: string
  readonly pid: string | null
  readonly sid: string | null
}

export interface AppSnap {
  readonly route: Route
  readonly prefs: UserPrefs
  readonly ready: boolean
  readonly dock: boolean
  readonly side: boolean
  readonly panel: Panel
  readonly undo: UndoItem | null
}

const BASE_PREFS: UserPrefs = Object.freeze({
  theme: THEME_MODE.AUTO,
  fontSize: PREFS_BASE.FONT_SIZE,
  font: FONT_FACE.SERIF,
  boardId: null,
  hints: [],
  autoClean: true,
  autoSpeak: false,
  bilingual: false,
  scope: READ_SCOPE.UNREAD,
  feedId: null,
  articleId: null,
  updatedAt: 0,
})

export const appStore = createStore<AppSnap>({
  route: ROOT_ROUTE,
  prefs: BASE_PREFS,
  ready: false,
  dock: false,
  side: true,
  panel: PANEL.NONE,
  undo: null,
})

const lastRoutes = new Map<ViewMode, Route>()
let undoTimer: ReturnType<typeof setTimeout> | undefined
let undoSeq = 0

export function useApp(): AppSnap {
  return useStore(appStore)
}

// 首屏：解析深链接并订阅浏览器前进后退
export function initRoute(): () => void {
  _syncFromPath()
  return onPathPop(_syncFromPath)
}

export function go(next: Route, replace = false): void {
  lastRoutes.set(next.mode, next)
  appStore.set({ route: next })
  pushPath(formatRoute(next), replace)
}

// 切换模式不丢状态；再次点当前模式回到该模式根
export function setMode(mode: ViewMode): void {
  const current = appStore.get().route
  if (current.mode === mode) {
    go({ ...ROOT_ROUTE, mode, articleId: mode === VIEW_MODE.READ ? current.articleId : null })
    return
  }
  go(lastRoutes.get(mode) ?? { ...ROOT_ROUTE, mode })
}

export function openArticle(articleId: string | null): void {
  go({ ...ROOT_ROUTE, articleId })
}

export function openSource(ref: SourceRef): void {
  go({
    ...ROOT_ROUTE,
    articleId: ref.articleId,
    pid: ref.pid,
    sid: ref.sid,
  })
}

export async function loadPrefs(): Promise<void> {
  try {
    const prefs = await fetchPrefs()
    appStore.set({ prefs, ready: true })
  } catch {
    appStore.set({ ready: true })
  }
}

// 偏好即改即生效，并静默写回服务端
export function setPrefs(edit: PrefsEdit): void {
  const prefs = appStore.get().prefs
  appStore.set({ prefs: { ...prefs, ...edit } })
  patchPrefs(edit).catch(() => undefined)
}

export function setPanel(panel: Panel): void {
  const current = appStore.get().panel
  appStore.set({ panel: current === panel ? PANEL.NONE : panel })
}

export function closePanel(): void {
  appStore.set({ panel: PANEL.NONE })
}

export function toggleDock(): void {
  appStore.set({ dock: !appStore.get().dock })
}

export function toggleSide(): void {
  appStore.set({ side: !appStore.get().side })
}

export function setSide(side: boolean): void {
  appStore.set({ side })
}

// 删除类动作给 4 秒纯图标撤销胶囊
export function showUndo(run: () => void): void {
  clearTimeout(undoTimer)
  undoSeq += 1
  appStore.set({ undo: { id: undoSeq, run } })
  undoTimer = setTimeout(clearUndo, UNDO_MS)
}

export function runUndo(): void {
  const item = appStore.get().undo
  clearUndo()
  item?.run()
}

export function clearUndo(): void {
  clearTimeout(undoTimer)
  appStore.set({ undo: null })
}

function _syncFromPath(): void {
  const host = readPath()
  const route = parseRoute(host.path, host.search)
  lastRoutes.set(route.mode, route)
  appStore.set({ route })
}
