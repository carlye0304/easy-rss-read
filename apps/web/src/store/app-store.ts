import { CANVAS_STYLE, FONT_FACE, PREFS_BASE, READ_SCOPE, THEME_MODE } from '@easy-rss/shared'
import type { PrefsEdit, UserPrefs } from '@easy-rss/shared'
import { fetchPrefs, patchPrefs } from '@/api/prefs'
import { ROOM, ROOT_ROUTE, formatRoute, parseRoute } from '@/domain/route'
import type { Room, Route, SheetView } from '@/domain/route'
import { onPathPop, pushPath, readPath } from '@/util/history'
import { MAP_SIDE, readMapSide, writeMapSide } from '@/util/split-pref'
import type { MapSide } from '@/util/split-pref'
import { createStore, useStore } from '@/store/core'

const UNDO_MS = 4000

export const PANEL = Object.freeze({
  NONE: 'none',
  TYPE: 'type',
  RSS: 'rss',
  BOARDS: 'boards',
} as const)

export type Panel = (typeof PANEL)[keyof typeof PANEL]

export const SIDE_MODE = Object.freeze({
  NONE: 'none',
  MAP: 'map',
} as const)

export type SideMode = (typeof SIDE_MODE)[keyof typeof SIDE_MODE]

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
  // 进入复习前所在的房间路由，关闭复习时原样回去
  readonly back: Route | null
  readonly prefs: UserPrefs
  readonly ready: boolean
  readonly panel: Panel
  readonly undo: UndoItem | null
  readonly side: SideMode
  readonly mapSide: MapSide
  readonly focusMode: boolean
}

const BASE_PREFS: UserPrefs = Object.freeze({
  theme: THEME_MODE.AUTO,
  canvasStyle: CANVAS_STYLE.PAPER,
  fontSize: PREFS_BASE.FONT_SIZE,
  readerWidth: PREFS_BASE.WIDTH_DEF,
  phraseChunk: true,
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
  back: null,
  prefs: BASE_PREFS,
  ready: false,
  panel: PANEL.NONE,
  undo: null,
  side: SIDE_MODE.NONE,
  mapSide: readMapSide(),
  focusMode: false,
})

const lastRoutes = new Map<Room, Route>()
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
  lastRoutes.set(next.room, next)
  const keepFocus = next.room === ROOM.STUDIO && appStore.get().focusMode
  appStore.set({ route: next, panel: PANEL.NONE, focusMode: keepFocus })
  pushPath(formatRoute(next), replace)
}

// 房间胶囊：回到该房间上次的位置
export function setRoom(room: Room): void {
  const current = appStore.get().route
  if (current.room === room) {
    return
  }
  if (room === ROOM.REVIEW) {
    openReview(null)
    return
  }
  const last = lastRoutes.get(room)
  if (room === ROOM.STUDIO && !last) {
    openStudio(appStore.get().prefs.boardId, appStore.get().prefs.articleId)
    return
  }
  go(last ?? { ...ROOT_ROUTE, room })
}

export function openShelf(): void {
  go(lastRoutes.get(ROOM.SHELF) ?? ROOT_ROUTE)
}

export function openSettings(): void {
  const cur = appStore.get().route
  if (cur.room === ROOM.SETTINGS) {
    return
  }
  appStore.set({ back: cur, panel: PANEL.NONE })
  go({ ...ROOT_ROUTE, room: ROOM.SETTINGS })
}

export function closeSettings(): void {
  const target = appStore.get().back ?? ROOT_ROUTE
  appStore.set({ back: null })
  go(target)
}

export function setSide(side: SideMode): void {
  appStore.set({ side })
}

export function toggleMap(): void {
  const cur = appStore.get().side
  appStore.set({ side: cur === SIDE_MODE.MAP ? SIDE_MODE.NONE : SIDE_MODE.MAP })
}

export function flipMapSide(): void {
  const next = appStore.get().mapSide === MAP_SIDE.LEFT ? MAP_SIDE.RIGHT : MAP_SIDE.LEFT
  writeMapSide(next)
  appStore.set({ mapSide: next })
}

export function toggleFocus(): void {
  const next = !appStore.get().focusMode
  appStore.set({ focusMode: next, panel: PANEL.NONE })
}

export function exitFocus(): void {
  if (appStore.get().focusMode) {
    appStore.set({ focusMode: false })
  }
}

export function openStudio(
  boardId: string | null,
  articleId: string | null = null,
  side?: SideMode,
): void {
  const prev = lastRoutes.get(ROOM.STUDIO)
  const sameBoard = prev?.boardId === boardId
  if (side !== undefined) {
    appStore.set({ side })
  }
  go({
    ...ROOT_ROUTE,
    room: ROOM.STUDIO,
    boardId,
    articleId: articleId ?? (sameBoard ? prev.articleId : null),
    view: prev?.view ?? ROOT_ROUTE.view,
  })
  if (articleId) {
    setPrefs({ articleId })
  }
}

// 工作台内切换文章标签页（不压历史）
export function setStudioArt(articleId: string | null): void {
  const route = appStore.get().route
  const next: Route = {
    ...route,
    articleId,
    pid: null,
    sid: null,
    nodeId: null,
  }
  go(next, true)
  if (articleId) {
    setPrefs({ articleId })
  }
}

// 学习集真实 ID 解析后（如 current）同步到地址栏
export function fixStudioBoard(boardId: string): void {
  const route = appStore.get().route
  if (route.room === ROOM.STUDIO && route.boardId !== boardId) {
    go({ ...route, boardId }, true)
  }
}

export function setSheetView(view: SheetView): void {
  const route = appStore.get().route
  go({ ...route, view }, true)
}

export function openReview(deckId: string | null): void {
  const cur = appStore.get().route
  const back = cur.room === ROOM.REVIEW ? appStore.get().back : cur
  appStore.set({ back })
  go({ ...ROOT_ROUTE, room: ROOM.REVIEW, boardId: deckId })
}

export function setDeck(deckId: string | null): void {
  go({ ...appStore.get().route, boardId: deckId }, true)
}

export function closeReview(): void {
  const back = appStore.get().back
  go(back ?? ROOT_ROUTE)
}

// 来源点回跳：在工作台切到该文章标签页并滚到原句
export function openSource(ref: SourceRef): void {
  const route = appStore.get().route
  const boardId = route.room === ROOM.STUDIO ? route.boardId : appStore.get().prefs.boardId
  const view = route.room === ROOM.STUDIO ? route.view : ROOT_ROUTE.view
  go({
    ...ROOT_ROUTE,
    room: ROOM.STUDIO,
    boardId,
    view,
    articleId: ref.articleId,
    pid: ref.pid,
    sid: ref.sid,
  }, route.room === ROOM.STUDIO)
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

// 结构类动作给 4 秒纯图标撤销胶囊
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
  lastRoutes.set(route.room, route)
  appStore.set({ route })
}
