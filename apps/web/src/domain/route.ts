import { VIEW_MODE } from '@easy-rss/shared'
import type { ViewMode } from '@easy-rss/shared'

const SEP = '/'
const PID_KEY = 'p'
const SID_KEY = 's'
const NODE_KEY = 'n'

const MODE_SEGMENT: Readonly<Record<ViewMode, string>> = Object.freeze({
  [VIEW_MODE.READ]: 'read',
  [VIEW_MODE.REVIEW]: 'review',
  [VIEW_MODE.BOARD]: 'map',
})

const SEGMENT_MODE: ReadonlyMap<string, ViewMode> = new Map(
  Object.entries(MODE_SEGMENT).map(([mode, segment]) => [segment, mode as ViewMode]),
)

export interface Route {
  readonly mode: ViewMode
  readonly articleId: string | null
  readonly pid: string | null
  readonly sid: string | null
  readonly cardId: string | null
  readonly boardId: string | null
  readonly nodeId: string | null
}

export const ROOT_ROUTE: Route = Object.freeze({
  mode: VIEW_MODE.READ,
  articleId: null,
  pid: null,
  sid: null,
  cardId: null,
  boardId: null,
  nodeId: null,
})

// 深链接：/read/:articleId?p=&s=、/review/:cardId、/map/:boardId?n=
export function parseRoute(path: string, search: string): Route {
  const parts = path.split(SEP).filter(Boolean).map(decodeURIComponent)
  const mode = SEGMENT_MODE.get(parts[0] ?? '') ?? VIEW_MODE.READ
  const id = parts[1] ?? null
  const query = new URLSearchParams(search)
  return {
    ...ROOT_ROUTE,
    mode,
    articleId: mode === VIEW_MODE.READ ? id : null,
    pid: query.get(PID_KEY),
    sid: query.get(SID_KEY),
    cardId: mode === VIEW_MODE.REVIEW ? id : null,
    boardId: mode === VIEW_MODE.BOARD ? id : null,
    nodeId: query.get(NODE_KEY),
  }
}

export function formatRoute(route: Route): string {
  const base = `${SEP}${MODE_SEGMENT[route.mode]}`
  const id = _routeId(route)
  const path = id ? `${base}${SEP}${encodeURIComponent(id)}` : base
  const query = new URLSearchParams()
  _setIf(query, PID_KEY, route.pid)
  _setIf(query, SID_KEY, route.sid)
  _setIf(query, NODE_KEY, route.nodeId)
  const text = query.toString()
  return text ? `${path}?${text}` : path
}

function _routeId(route: Route): string | null {
  if (route.mode === VIEW_MODE.REVIEW) {
    return route.cardId
  }
  if (route.mode === VIEW_MODE.BOARD) {
    return route.boardId
  }
  return route.articleId
}

function _setIf(query: URLSearchParams, key: string, value: string | null): void {
  if (value) {
    query.set(key, value)
  }
}
