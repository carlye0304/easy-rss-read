import { READ_SCOPE } from '@easy-rss/shared'
import type { Board, BoardPeek, BoardView, ReadScope } from '@easy-rss/shared'

const FAN_LIMIT = 3
const FULL_PCT = 100
const PAD_LEN = 2
const ZERO_CH = '0'
const PLATE_MOD = 4
const FALLBACK_INIT = 'R'
const DATE_SEP = '/'
const PAIR_SEP = ':'
const LIST_SEP = '|'
const HEAD_CLEAN_RE = /^[^A-Za-z0-9\u4e00-\u9fff]+/

export const STITCH_TOPS: readonly number[] = Object.freeze([15, 21, 47, 53, 79, 85])

export const SCOPE_ORDER: readonly ReadScope[] = Object.freeze([
  READ_SCOPE.UNREAD,
  READ_SCOPE.ALL,
  READ_SCOPE.STARRED,
])

export type ArtBoards = Readonly<Record<string, readonly string[]>>

export type BoardSlice = Pick<BoardView, 'board' | 'articles'>

export function plateSlot(index: number): number {
  const rem = index % PLATE_MOD
  return rem < 0 ? rem + PLATE_MOD : rem
}

export function coverDate(at: number): string {
  if (at <= 0) {
    return ''
  }
  const date = new Date(at)
  const month = String(date.getMonth() + 1).padStart(PAD_LEN, ZERO_CH)
  const day = String(date.getDate()).padStart(PAD_LEN, ZERO_CH)
  return `${month}${DATE_SEP}${day}`
}

// 书封顶部的扇形纸页：最多露出前 3 篇，倒序后最新一篇压在最前显示标题
export function coverSlips(arts?: readonly BoardPeek[]): readonly BoardPeek[] {
  if (!arts || arts.length === 0) {
    return []
  }
  return arts.slice(0, FAN_LIMIT).reverse()
}

export function feedInitial(title: string): string {
  const clean = title.replace(HEAD_CLEAN_RE, '').trim()
  const head = Array.from(clean)[0]
  return head ? head.toUpperCase() : FALLBACK_INIT
}

export function artPct(read: boolean, ratio = 0): number {
  if (read) {
    return FULL_PCT
  }
  const safe = Math.max(0, Math.min(1, ratio))
  return Math.round(safe * FULL_PCT)
}

export function scopeSlot(scope: ReadScope): number {
  const idx = SCOPE_ORDER.indexOf(scope)
  return idx < 0 ? 0 : idx
}

// 根据各学习集详情记录每篇文章所属的学习集列表，保持书架顺序并去重
export function indexArtBoards(
  views: readonly BoardSlice[],
  boards: readonly Board[],
): ArtBoards {
  const buckets = new Map<string, Set<string>>()
  for (const view of views) {
    for (const art of view.articles) {
      let set = buckets.get(art.id)
      if (!set) {
        set = new Set<string>()
        buckets.set(art.id, set)
      }
      set.add(view.board.id)
    }
  }
  const order = boards.map((item) => item.id)
  const out: Record<string, readonly string[]> = {}
  for (const [artId, set] of buckets.entries()) {
    out[artId] = _orderIds(set, order)
  }
  return out
}

export function syncViewArts(
  prev: ArtBoards,
  view: BoardSlice,
  boards: readonly Board[],
): ArtBoards {
  const boardId = view.board.id
  const active = new Set(view.articles.map((item) => item.id))
  const keys = new Set([...Object.keys(prev), ...active])
  const order = boards.map((item) => item.id)
  const out: Record<string, readonly string[]> = {}
  for (const artId of keys) {
    const next = new Set(prev[artId] ?? [])
    if (active.has(artId)) {
      next.add(boardId)
    } else {
      next.delete(boardId)
    }
    if (next.size > 0) {
      out[artId] = _orderIds(next, order)
    }
  }
  return out
}

export function hasArtBoard(map: ArtBoards, boardId: string, articleId: string): boolean {
  const list = map[articleId]
  return Boolean(list?.includes(boardId))
}

export function boardsForArt(map: ArtBoards, articleId: string, boards: readonly Board[]): readonly Board[] {
  const ids = map[articleId]
  if (!ids || ids.length === 0) {
    return []
  }
  const set = new Set(ids)
  return boards.filter((item) => set.has(item.id))
}

export function firstBoardId(
  map: ArtBoards,
  articleId: string,
  boards: readonly Board[],
): string | null {
  return boardsForArt(map, articleId, boards)[0]?.id ?? null
}

export function boardSyncKey(boards: readonly Board[]): string {
  return boards.map((item) => `${item.id}${PAIR_SEP}${String(item.artCount)}`).join(LIST_SEP)
}

function _orderIds(set: ReadonlySet<string>, order: readonly string[]): readonly string[] {
  const ranked = order.filter((id) => set.has(id))
  for (const id of set) {
    if (!ranked.includes(id)) {
      ranked.push(id)
    }
  }
  return ranked
}
