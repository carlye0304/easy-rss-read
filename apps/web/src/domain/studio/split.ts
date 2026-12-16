import type { Anchor, BoardArt, ExcerptMark, MapNode } from '@easy-rss/shared'

export const SPLIT_MIN = 28
export const SPLIT_MAX = 72
export const SPLIT_DEF = 50
export const SPLIT_STEP = 2

const SPLIT_SNAP = 1.6
const DETENT_PEEK_PX = 154
const DETENT_HALF = 0.54
const HUNDRED = 100

// 手机端工作台底板三档：露头、半屏、全高
export const DETENT = Object.freeze({
  PEEK: 0,
  HALF: 1,
  FULL: 2,
} as const)

export type Detent = (typeof DETENT)[keyof typeof DETENT]

const DETENT_ORDER: readonly Detent[] = Object.freeze([DETENT.PEEK, DETENT.HALF, DETENT.FULL])

export interface SentHit {
  readonly nodeId: string
  readonly color: string
}

export interface HitIndex {
  readonly bySid: ReadonlyMap<string, SentHit>
  readonly byPid: ReadonlyMap<string, SentHit>
}

// 分栏比例夹在 28%–72%，距中点小于 1.6 个百分点自动吸附到 50%
export function clampSplit(raw: number): number {
  if (!Number.isFinite(raw)) {
    return SPLIT_DEF
  }
  const bounded = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, raw))
  if (Math.abs(bounded - SPLIT_DEF) < SPLIT_SNAP) {
    return SPLIT_DEF
  }
  return Math.round(bounded * HUNDRED) / HUNDRED
}

export function stepSplit(current: number, dir: number): number {
  const next = current + Math.sign(dir) * SPLIT_STEP
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(next)))
}

export function nextDetent(cur: Detent): Detent {
  const idx = DETENT_ORDER.indexOf(cur)
  return DETENT_ORDER[(idx + 1) % DETENT_ORDER.length] ?? DETENT.PEEK
}

// 松手时按当前底板像素高度吸附到最近的一档
export function snapDetent(heightPx: number, stageHeight: number): Detent {
  if (stageHeight <= 0) {
    return DETENT.PEEK
  }
  const targets: readonly [Detent, number][] = [
    [DETENT.PEEK, DETENT_PEEK_PX],
    [DETENT.HALF, stageHeight * DETENT_HALF],
    [DETENT.FULL, stageHeight],
  ]
  let best: Detent = DETENT.PEEK
  let bestDist = Number.POSITIVE_INFINITY
  for (const [slot, target] of targets) {
    const dist = Math.abs(heightPx - target)
    if (dist < bestDist) {
      best = slot
      bestDist = dist
    }
  }
  return best
}

// 工作台当前应激活的文章：路由指定优先，否则取学习集第一篇，再退到列表首篇
export function pickActiveArt(
  routeArtId: string | null,
  articles: readonly BoardArt[],
  fallbackId: string | null,
): string | null {
  if (routeArtId) {
    return routeArtId
  }
  return articles[0]?.id ?? fallbackId
}

// 移出某篇标签页后应切到的邻居文章
export function afterDropArt(
  articles: readonly BoardArt[],
  droppedId: string,
  activeId: string | null,
): string | null {
  const idx = articles.findIndex((item) => item.id === droppedId)
  const rest = articles.filter((item) => item.id !== droppedId)
  if (activeId && activeId !== droppedId) {
    return activeId
  }
  const pickIdx = idx < 0 ? 0 : Math.min(idx, rest.length - 1)
  return rest[pickIdx]?.id ?? null
}

// 建当前文章在画板里的摘录索引：同时覆盖主摘录位置与合并进卡片的附加摘录位置
export function indexNodeHits(
  nodes: readonly MapNode[],
  articleId: string,
  boardColor: string,
): HitIndex {
  const bySid = new Map<string, SentHit>()
  const byPid = new Map<string, SentHit>()
  for (const node of nodes) {
    const tone = node.tagColor || node.color || boardColor
    const hit: SentHit = { nodeId: node.id, color: tone }
    _putAnchor(node.anchor, articleId, hit, bySid, byPid)
    for (const extra of node.extras) {
      _putAnchor(extra.anchor, articleId, hit, bySid, byPid)
    }
  }
  return { bySid, byPid }
}

export function findSentHit(
  hits: HitIndex,
  excerpts: readonly ExcerptMark[],
  boardId: string | null,
  loc: { readonly pid: string; readonly sid: string },
): SentHit | null {
  const direct = hits.bySid.get(loc.sid) ?? hits.byPid.get(loc.pid)
  if (direct) {
    return direct
  }
  if (!boardId) {
    return null
  }
  const mark = excerpts.find((item) => (
    item.boardId === boardId
    && (item.sid === loc.sid || (item.sid === null && item.pid === loc.pid))
  ))
  return mark ? { nodeId: mark.nodeId, color: mark.color } : null
}

function _putAnchor(
  anchor: Anchor | null,
  articleId: string,
  hit: SentHit,
  bySid: Map<string, SentHit>,
  byPid: Map<string, SentHit>,
): void {
  if (anchor?.articleId !== articleId) {
    return
  }
  if (anchor.sid) {
    if (!bySid.has(anchor.sid)) {
      bySid.set(anchor.sid, hit)
    }
    return
  }
  if (!byPid.has(anchor.pid)) {
    byPid.set(anchor.pid, hit)
  }
}
