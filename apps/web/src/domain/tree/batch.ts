import { EDGE_KIND } from '@easy-rss/shared'
import type { BoardView, EdgeIn, MapNode, MergedItem, NodeIn } from '@easy-rss/shared'
import { bucketTree, chainTo, dedupeOrder, hasCycle } from '@/domain/tree/forest'
import type { MoveSlot } from '@/domain/tree/moves'

export const TOPIC_PLACE = Object.freeze({
  ROOT: 'root',
  SIBLING: 'sibling',
  CHILD: 'child',
} as const)

export type TopicPlace = (typeof TOPIC_PLACE)[keyof typeof TOPIC_PLACE]

export interface TopicDraft {
  readonly place: TopicPlace
  readonly refId: string | null
  readonly title: string
  readonly note: string
  readonly tagColor: string
}

export interface PrunedSel {
  readonly selectedIds: readonly string[]
  readonly mountId: string | null
}

export interface CardJob {
  readonly nodeId: string | null
  readonly articleId: string
  readonly sid: string | null
}

export interface MoveJob {
  readonly id: string
  readonly slot: MoveSlot
}

const KEY_SEP = ':'

export function targetIds(selectedIds: readonly string[], fallbackId: string | null): string[] {
  if (selectedIds.length > 0) {
    return dedupeOrder(selectedIds)
  }
  return fallbackId ? [fallbackId] : []
}

export function topicSlot(
  nodes: readonly MapNode[],
  focusId: string | null,
  draft: TopicDraft,
): MoveSlot {
  if (draft.place === TOPIC_PLACE.CHILD) {
    return { parentId: draft.refId ?? focusId }
  }
  if (draft.place === TOPIC_PLACE.SIBLING && draft.refId) {
    return _sibAfterSlot(nodes, draft.refId)
  }
  return { parentId: focusId }
}

export function pruneClosedSel(
  nodes: readonly MapNode[],
  closedId: string,
  selectedIds: readonly string[],
  mountId: string | null,
): PrunedSel {
  const kept = selectedIds.filter((id) => id === closedId || !hasCycle(nodes, closedId, id))
  const shiftMount = Boolean(mountId && mountId !== closedId && hasCycle(nodes, closedId, mountId))
  return {
    selectedIds: kept,
    mountId: shiftMount ? closedId : mountId,
  }
}

export function collectCardJobs(nodes: readonly MapNode[], ids: readonly string[]): readonly CardJob[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const seen = new Set<string>()
  const jobs: CardJob[] = []
  for (const id of ids) {
    const node = byId.get(id)
    if (node) {
      _pushPrimaryJob(node, seen, jobs)
      _pushExtraJobs(node.extras, seen, jobs)
    }
  }
  return jobs
}

export function staleDropIds(prev: BoardView, cur: BoardView): readonly string[] {
  const prevById = new Map(prev.nodes.map((item) => [item.id, item]))
  return cur.nodes
    .filter((node) => {
      const old = prevById.get(node.id)
      return !old || node.extras.length !== old.extras.length
    })
    .map((node) => node.id)
}

export function missingTopDown(
  prevNodes: readonly MapNode[],
  existing: ReadonlySet<string>,
): readonly MapNode[] {
  return [...prevNodes]
    .filter((node) => !existing.has(node.id))
    .sort((a, b) => chainTo(prevNodes, a.id).length - chainTo(prevNodes, b.id).length)
}

export function toNodeIn(node: MapNode, idMap: ReadonlyMap<string, string>): NodeIn {
  const pid = node.parentId ? (idMap.get(node.parentId) ?? node.parentId) : undefined
  return {
    kind: node.kind,
    text: node.text,
    summary: node.summary,
    cardTitle: node.cardTitle,
    note: node.note,
    tagColor: node.tagColor,
    isFrame: node.isFrame,
    ...(node.anchor ? { anchor: node.anchor } : {}),
    ...(pid ? { parentId: pid } : {}),
    ...(!node.inbox ? { x: node.x, y: node.y } : {}),
  }
}

export function buildMoveJobs(
  prevNodes: readonly MapNode[],
  idMap: ReadonlyMap<string, string>,
): readonly MoveJob[] {
  const jobs: MoveJob[] = []
  for (const [parentId, list] of bucketTree(prevNodes)) {
    const mappedParent = parentId ? (idMap.get(parentId) ?? parentId) : null
    for (const [index, item] of list.entries()) {
      jobs.push({
        id: idMap.get(item.id) ?? item.id,
        slot: { parentId: mappedParent, index },
      })
    }
  }
  return jobs
}

export function buildRelInputs(
  prev: BoardView,
  idMap: ReadonlyMap<string, string>,
): readonly EdgeIn[] {
  return prev.edges
    .filter((edge) => edge.kind === EDGE_KIND.RELATION)
    .map((edge): EdgeIn => ({
      from: idMap.get(edge.from) ?? edge.from,
      to: idMap.get(edge.to) ?? edge.to,
      kind: EDGE_KIND.RELATION,
    }))
}

function _sibAfterSlot(nodes: readonly MapNode[], refId: string): MoveSlot {
  const ref = nodes.find((item) => item.id === refId)
  const parentId = ref?.parentId ?? null
  const sibs = bucketTree(nodes).get(parentId) ?? []
  const idx = sibs.findIndex((item) => item.id === refId)
  return { parentId, ...(idx >= 0 ? { index: idx + 1 } : {}) }
}

function _pushPrimaryJob(node: MapNode, seen: Set<string>, jobs: CardJob[]): void {
  const anchor = node.anchor
  if (!anchor) {
    return
  }
  const key = `${anchor.articleId}${KEY_SEP}${anchor.sid ?? anchor.pid}`
  if (seen.has(key)) {
    return
  }
  seen.add(key)
  jobs.push({ nodeId: node.id, articleId: anchor.articleId, sid: anchor.sid ?? null })
}

function _pushExtraJobs(extras: readonly MergedItem[], seen: Set<string>, jobs: CardJob[]): void {
  for (const extra of extras) {
    _pushOneExtra(extra, seen, jobs)
  }
}

function _pushOneExtra(extra: MergedItem, seen: Set<string>, jobs: CardJob[]): void {
  const artId = extra.anchor?.articleId
  const sid = extra.anchor?.sid
  if (!artId || !sid) {
    return
  }
  const key = `${artId}${KEY_SEP}${sid}`
  if (seen.has(key)) {
    return
  }
  seen.add(key)
  jobs.push({ nodeId: null, articleId: artId, sid })
}
