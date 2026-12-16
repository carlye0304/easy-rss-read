const SEP = '/'
const ART_KEY = 'article'
const VIEW_KEY = 'view'
const BOARD_KEY = 'boardId'
const PID_KEY = 'p'
const SID_KEY = 's'
const NODE_KEY = 'n'
const LEGACY_READ = 'read'
const LEGACY_MAP = 'map'

// 四个独立房间：书架（首页）、研读工作台、复习圣殿、设置页
export const ROOM = Object.freeze({
  SHELF: 'shelf',
  STUDIO: 'studio',
  REVIEW: 'review',
  SETTINGS: 'settings',
} as const)

export type Room = (typeof ROOM)[keyof typeof ROOM]

// 工作台右侧同一棵树的两种呈现
export const SHEET_VIEW = Object.freeze({
  MAP: 'map',
  OUTLINE: 'outline',
} as const)

export type SheetView = (typeof SHEET_VIEW)[keyof typeof SHEET_VIEW]

export const ROOM_LIST: readonly Room[] = Object.freeze([ROOM.SHELF, ROOM.STUDIO, ROOM.REVIEW])

export interface Route {
  readonly room: Room
  // 工作台 = 打开的学习集；复习 = 卡组筛选（null 为全部）
  readonly boardId: string | null
  readonly articleId: string | null
  readonly pid: string | null
  readonly sid: string | null
  readonly nodeId: string | null
  readonly view: SheetView
}

export const ROOT_ROUTE: Route = Object.freeze({
  room: ROOM.SHELF,
  boardId: null,
  articleId: null,
  pid: null,
  sid: null,
  nodeId: null,
  view: SHEET_VIEW.MAP,
})

const VIEW_SET: ReadonlySet<string> = new Set(Object.values(SHEET_VIEW))

// 深链接：/、/studio/:boardId?article=&view=&p=&s=&n=、/review?boardId=
// 兼容旧版 /read/:articleId 与 /map/:boardId
export function parseRoute(path: string, search: string): Route {
  const parts = path.split(SEP).filter(Boolean).map(decodeURIComponent)
  const head = parts[0] ?? ''
  const id = parts[1] ?? null
  const query = new URLSearchParams(search)
  const base: Route = {
    ...ROOT_ROUTE,
    pid: query.get(PID_KEY),
    sid: query.get(SID_KEY),
    nodeId: query.get(NODE_KEY),
    view: _readView(query.get(VIEW_KEY)),
  }
  return _routeForHead(head, id, query, base)
}

export function formatRoute(route: Route): string {
  if (route.room === ROOM.SHELF) {
    return SEP
  }
  if (route.room === ROOM.SETTINGS) {
    return `${SEP}${ROOM.SETTINGS}`
  }
  const query = new URLSearchParams()
  if (route.room === ROOM.REVIEW) {
    _setIf(query, BOARD_KEY, route.boardId)
    return _withQuery(`${SEP}${ROOM.REVIEW}`, query)
  }
  _setIf(query, ART_KEY, route.articleId)
  _setIf(query, VIEW_KEY, route.view === SHEET_VIEW.MAP ? null : route.view)
  _setIf(query, PID_KEY, route.pid)
  _setIf(query, SID_KEY, route.sid)
  _setIf(query, NODE_KEY, route.nodeId)
  const base = `${SEP}${ROOM.STUDIO}`
  const path = route.boardId ? `${base}${SEP}${encodeURIComponent(route.boardId)}` : base
  return _withQuery(path, query)
}

function _routeForHead(head: string, id: string | null, query: URLSearchParams, base: Route): Route {
  if (head === ROOM.SETTINGS) {
    return { ...ROOT_ROUTE, room: ROOM.SETTINGS }
  }
  if (head === ROOM.REVIEW) {
    return { ...base, room: ROOM.REVIEW, boardId: query.get(BOARD_KEY) }
  }
  if (head === LEGACY_READ) {
    return { ...base, room: id ? ROOM.STUDIO : ROOM.SHELF, articleId: id }
  }
  if (head === ROOM.STUDIO || head === LEGACY_MAP) {
    return { ...base, room: ROOM.STUDIO, boardId: id, articleId: query.get(ART_KEY) }
  }
  return ROOT_ROUTE
}

function _readView(raw: string | null): SheetView {
  return raw && VIEW_SET.has(raw) ? (raw as SheetView) : SHEET_VIEW.MAP
}

function _withQuery(path: string, query: URLSearchParams): string {
  const text = query.toString()
  return text ? `${path}?${text}` : path
}

function _setIf(query: URLSearchParams, key: string, value: string | null): void {
  if (value) {
    query.set(key, value)
  }
}
