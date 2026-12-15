import { EDGE_KIND, NODE_KIND } from '@easy-rss/shared'
import type { BoardView, MapNode, NodeEdit } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { saveCard } from '@/api/study'
import { cardView } from '@/domain/board'
import * as batch from '@/domain/tree/batch'
import type { CardJob, TopicDraft, TopicPlace } from '@/domain/tree/batch'
import { bucketTree, dedupeOrder, hasCycle, pickRoots } from '@/domain/tree/forest'
import { applyLocalMove, stepMove } from '@/domain/tree/moves'
import type { MoveSlot, TreeAct } from '@/domain/tree/moves'
import { showUndo } from '@/store/app-store'
import * as store from '@/store/board-store'
import { loadReview } from '@/store/review-store'

export const TOPIC_PLACE = batch.TOPIC_PLACE
export type { TopicDraft, TopicPlace }

export interface NodeForm {
  readonly cardTitle: string
  readonly note: string
  readonly tagColor: string
}

const MIN_PAIR = 2

export async function createTopic(draft: TopicDraft): Promise<MapNode | null> {
  const snap = store.boardStore.get()
  const view = snap.view
  const clean = draft.title.trim()
  if (!view || !clean) {
    return null
  }
  const slot = batch.topicSlot(view.nodes, snap.focusId, draft)
  if (slot.parentId) {
    await _ensureOpen(view, slot.parentId)
  }
  const saved = await api.addNode(view.board.id, {
    kind: NODE_KIND.TOPIC,
    cardTitle: clean,
    text: '',
    note: draft.note.trim(),
    tagColor: draft.tagColor,
    ...(slot.parentId ? { parentId: slot.parentId } : { x: 0, y: 0 }),
    ...(slot.index !== undefined ? { sortOrder: slot.index } : {}),
  })
  store.commitView(await api.fetchBoard(view.board.id), saved.node.id)
  return saved.node
}

export async function saveNodeEdit(nodeId: string, form: NodeForm): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const patch: NodeEdit = {
    cardTitle: form.cardTitle.trim(),
    note: form.note.trim(),
    tagColor: form.tagColor,
  }
  store.patchLocalNode(nodeId, patch)
  store.replaceLocal(await api.editNode(view.board.id, nodeId, patch))
}

export async function toggleFold(nodeId: string): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const target = view?.nodes.find((item) => item.id === nodeId)
  const kids = view ? (bucketTree(view.nodes).get(nodeId) ?? []) : []
  if (!view || !target || kids.length === 0) {
    return
  }
  const nextClosed = !target.collapsed
  if (nextClosed) {
    const pruned = batch.pruneClosedSel(view.nodes, nodeId, snap.selectedIds, snap.mountId)
    store.boardStore.set({
      selectedIds: pruned.selectedIds,
      selectedId: pruned.selectedIds[0] ?? pruned.mountId,
      mountId: pruned.mountId,
    })
  }
  store.patchLocalNode(nodeId, { collapsed: nextClosed })
  store.replaceLocal(await api.editNode(view.board.id, nodeId, { collapsed: nextClosed }))
}

export async function toggleFrame(nodeId: string): Promise<void> {
  const view = store.boardStore.get().view
  const target = view?.nodes.find((item) => item.id === nodeId)
  if (!view || !target) {
    return
  }
  const nextFrame = !target.isFrame
  store.patchLocalNode(nodeId, { isFrame: nextFrame })
  store.replaceLocal(await api.editNode(view.board.id, nodeId, { isFrame: nextFrame }))
}

export async function relocateNode(nodeId: string, slot: MoveSlot): Promise<void> {
  const view = store.boardStore.get().view
  if (!view || hasCycle(view.nodes, nodeId, slot.parentId)) {
    return
  }
  const prev = view
  store.boardStore.set({ view: { ...view, nodes: applyLocalMove(view.nodes, nodeId, slot) } })
  try {
    if (slot.parentId) {
      await _ensureOpen(prev, slot.parentId)
    }
    store.applyView(await api.moveNode(prev.board.id, nodeId, slot))
  } catch {
    store.applyView(prev)
  }
}

export async function stepTreeNode(nodeId: string, act: TreeAct): Promise<boolean> {
  const view = store.boardStore.get().view
  const slot = view ? stepMove(view.nodes, nodeId, act) : null
  if (!slot) {
    return false
  }
  await relocateNode(nodeId, slot)
  return true
}

export async function tagSelected(tagColor: string, fallbackId: string | null = null): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = batch.targetIds(snap.selectedIds, fallbackId)
  if (!view || ids.length === 0) {
    return
  }
  const set = new Set(ids)
  const nodes = view.nodes.map((item) => (set.has(item.id) ? { ...item, tagColor } : item))
  store.boardStore.set({ view: { ...view, nodes } })
  await Promise.all(ids.map((id) => api.editNode(view.board.id, id, { tagColor })))
}

export async function cardsFromPick(fallbackId: string | null): Promise<number> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = batch.targetIds(snap.selectedIds, fallbackId)
  if (!view || ids.length === 0) {
    return 0
  }
  const jobs = batch.collectCardJobs(view.nodes, ids)
  await _seqEach(jobs, (job) => _runCardJob(view.board.id, job))
  if (jobs.length > 0) {
    await loadReview()
  }
  return jobs.length
}

export async function groupSelected(): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view || snap.selectedIds.length < MIN_PAIR) {
    return
  }
  const roots = pickRoots(view.nodes, snap.selectedIds)
  const ids = roots.length >= MIN_PAIR ? roots : dedupeOrder(snap.selectedIds)
  if (ids.length < MIN_PAIR) {
    return
  }
  const head = view.nodes.find((item) => item.id === ids[0])
  const prevIds = new Set(view.nodes.map((item) => item.id))
  const next = await api.groupNodes(view.board.id, {
    nodeIds: ids,
    title: head ? cardView(head).title : undefined,
    isFrame: true,
    ...(head?.tagColor ? { tagColor: head.tagColor } : {}),
  })
  const group = next.nodes.find((item) => !prevIds.has(item.id))
  store.commitView(next, group?.id ?? null)
  _armUndo(view.board.id, view)
}

export async function mergeSelected(): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = dedupeOrder(snap.selectedIds)
  if (!view || ids.length < MIN_PAIR) {
    return
  }
  const next = await api.mergeNodes(view.board.id, { nodeIds: ids, targetId: ids[0] })
  store.commitView(next, ids[0] ?? null)
  _armUndo(view.board.id, view)
}

export async function removeSelected(fallbackId: string | null): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = batch.targetIds(snap.selectedIds, fallbackId)
  if (!view || ids.length === 0) {
    return
  }
  await _seqEach(ids, (id) => api.dropNode(view.board.id, id))
  store.commitView(await api.fetchBoard(view.board.id), null)
  _armUndo(view.board.id, view)
}

export async function autoGroupBoard(): Promise<boolean> {
  const view = store.boardStore.get().view
  const hasLoose = Boolean(view?.nodes.some((n) => n.parentId === null && n.anchor !== null))
  if (!view || !hasLoose) {
    return false
  }
  const next = await api.autoGroup(view.board.id)
  store.boardStore.set({ focusId: null })
  store.commitView(next, null)
  _armUndo(view.board.id, view)
  return true
}

export async function linkRelation(fromId: string, toId: string): Promise<void> {
  const view = store.boardStore.get().view
  if (!view || fromId === toId) {
    return
  }
  const edge = await api.addEdge(view.board.id, { from: fromId, to: toId, kind: EDGE_KIND.RELATION })
  store.applyView(await api.fetchBoard(view.board.id))
  showUndo(() => {
    void unlinkRelation(edge.id)
  })
}

export async function unlinkRelation(edgeId: string): Promise<void> {
  const view = store.boardStore.get().view
  if (view) {
    store.applyView(await api.dropEdge(view.board.id, edgeId))
  }
}

function _armUndo(boardId: string, prev: BoardView): void {
  showUndo(() => {
    void _restoreTree(boardId, prev)
  })
}

async function _seqEach<T>(items: readonly T[], run: (item: T) => Promise<unknown>): Promise<void> {
  await items.reduce<Promise<void>>(
    (chain, item) => chain.then(async () => {
      await run(item)
    }),
    Promise.resolve(),
  )
}

async function _ensureOpen(view: BoardView, parentId: string): Promise<void> {
  const parent = view.nodes.find((item) => item.id === parentId)
  if (parent?.collapsed) {
    await api.editNode(view.board.id, parentId, { collapsed: false })
  }
}

async function _runCardJob(boardId: string, job: CardJob): Promise<void> {
  if (job.nodeId) {
    await store.cardFromNode(job.nodeId)
    return
  }
  if (job.sid && boardId) {
    await saveCard({ articleId: job.articleId, sid: job.sid })
  }
}

async function _restoreTree(boardId: string, prev: BoardView): Promise<void> {
  const cur = await api.fetchBoard(boardId)
  await _seqEach(batch.staleDropIds(prev, cur), (id) => api.dropNode(boardId, id).catch(() => null))
  const mid = await api.fetchBoard(boardId)
  const missing = batch.missingTopDown(prev.nodes, new Set(mid.nodes.map((n) => n.id)))
  const idMap = new Map<string, string>()
  await _seqEach(missing, async (node) => {
    const saved = await api.addNode(boardId, batch.toNodeIn(node, idMap))
    idMap.set(node.id, saved.node.id)
    await _remergeExtras(boardId, saved.node.id, node)
  })
  await _seqEach(batch.buildMoveJobs(prev.nodes, idMap), (job) =>
    api.moveNode(boardId, job.id, job.slot).catch(() => null),
  )
  await Promise.all(
    batch.buildRelInputs(prev, idMap).map((edge) => api.addEdge(boardId, edge).catch(() => null)),
  )
  store.commitView(await api.fetchBoard(boardId), null)
}

async function _remergeExtras(boardId: string, targetId: string, orig: MapNode): Promise<void> {
  if (orig.extras.length === 0) {
    return
  }
  const extraIds: string[] = []
  await _seqEach(orig.extras, async (extra) => {
    const temp = await api.addNode(boardId, {
      kind: extra.anchor ? NODE_KIND.EXCERPT : NODE_KIND.TOPIC,
      text: extra.text,
      ...(extra.anchor ? { anchor: extra.anchor } : { x: orig.x, y: orig.y }),
    })
    extraIds.push(temp.node.id)
  })
  await api.mergeNodes(boardId, { nodeIds: [targetId, ...extraIds], targetId })
}
