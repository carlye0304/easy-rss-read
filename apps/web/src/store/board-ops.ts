import { EDGE_KIND } from '@easy-rss/shared'
import type { BoardView, MapEdge, MapNode } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { cardView } from '@/domain/board'
import * as batch from '@/domain/tree/batch'
import type { TopicDraft, TopicPlace } from '@/domain/tree/batch'
import { bucketTree, dedupeOrder, hasCycle, pickRoots } from '@/domain/tree/forest'
import { applyLocalMove, stepMove } from '@/domain/tree/moves'
import type { MoveSlot, TreeAct } from '@/domain/tree/moves'
import { showUndo } from '@/store/app-store'
import * as store from '@/store/board-store'
import * as edgeFl from '@/store/canvas/edge-flight'
import * as nodeFl from '@/store/canvas/node-flight'
import * as sync from '@/store/canvas/tree-sync'
import { restoreBoard, runCardJobs, seqEach } from '@/store/canvas/tree-undo'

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
  const rawSlot = batch.topicSlot(view.nodes, snap.focusId, draft)
  const parentId = rawSlot.parentId ? nodeFl.aliasNodeId(rawSlot.parentId) : null
  const slot: MoveSlot = { ...rawSlot, parentId }
  const wasClosed = Boolean(parentId && view.nodes.find((item) => item.id === parentId)?.collapsed)
  const tempId = sync.insertTopicNode(view, clean, draft, slot)
  return sync.syncNewTopic(view.board.id, tempId, clean, draft, { slot, wasClosed })
}

export async function saveNodeEdit(nodeId: string, form: NodeForm): Promise<void> {
  await sync.patchBoardNode(nodeId, {
    cardTitle: form.cardTitle.trim(),
    note: form.note.trim(),
    tagColor: form.tagColor,
  })
}

export async function toggleFold(nodeId: string): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const target = view?.nodes.find((item) => item.id === targetId)
  const kids = view ? (bucketTree(view.nodes).get(targetId) ?? []) : []
  if (!view || !target || kids.length === 0) {
    return
  }
  const nextClosed = !target.collapsed
  if (nextClosed) {
    const pruned = batch.pruneClosedSel(view.nodes, targetId, snap.selectedIds, snap.mountId)
    store.boardStore.set({
      selectedIds: pruned.selectedIds,
      selectedId: pruned.selectedIds[0] ?? pruned.mountId,
      mountId: pruned.mountId,
    })
  }
  await sync.patchBoardNode(targetId, { collapsed: nextClosed })
}

export async function toggleFrame(nodeId: string): Promise<void> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const target = view?.nodes.find((item) => item.id === targetId)
  if (!view || !target) {
    return
  }
  await sync.patchBoardNode(targetId, { isFrame: !target.isFrame })
}

export async function relocateNode(nodeId: string, slot: MoveSlot): Promise<void> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const pid = slot.parentId ? nodeFl.aliasNodeId(slot.parentId) : null
  const cleanSlot: MoveSlot = { ...slot, parentId: pid }
  if (!view || hasCycle(view.nodes, targetId, pid)) {
    return
  }
  const prev = view
  const wasClosed = Boolean(pid && view.nodes.find((item) => item.id === pid)?.collapsed)
  const rev = nodeFl.bumpTreeRev()
  store.boardStore.set({ view: { ...view, nodes: applyLocalMove(view.nodes, targetId, cleanSlot) } })
  if (nodeFl.moveTempNode(targetId, cleanSlot)) {
    if (wasClosed && pid) {
      void sync.openAsyncParent(prev.board.id, pid)
    }
    return
  }
  await sync.syncRelocate(prev, targetId, cleanSlot, wasClosed, rev)
}

export async function stepTreeNode(nodeId: string, act: TreeAct): Promise<boolean> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const slot = view ? stepMove(view.nodes, targetId, act) : null
  if (!slot) {
    return false
  }
  await relocateNode(targetId, slot)
  return true
}

export async function tagSelected(tagColor: string, fallbackId: string | null = null): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = dedupeOrder(batch.targetIds(snap.selectedIds, fallbackId).map(nodeFl.aliasNodeId))
  if (!view || ids.length === 0) {
    return
  }
  await Promise.all(ids.map((id) => sync.patchBoardNode(id, { tagColor })))
}

export async function cardsFromPick(fallbackId: string | null): Promise<number> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = dedupeOrder(batch.targetIds(snap.selectedIds, fallbackId).map(nodeFl.aliasNodeId))
  if (!view || ids.length === 0) {
    return 0
  }
  return runCardJobs(view.board.id, batch.collectCardJobs(view.nodes, ids))
}

export async function groupSelected(): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view || snap.selectedIds.length < MIN_PAIR) {
    return
  }
  const roots = pickRoots(view.nodes, snap.selectedIds)
  const ids = (roots.length >= MIN_PAIR ? roots : dedupeOrder(snap.selectedIds)).map(nodeFl.aliasNodeId)
  if (ids.length < MIN_PAIR) {
    return
  }
  const head = view.nodes.find((item) => item.id === ids[0])
  const prevIds = new Set(view.nodes.map((item) => item.id))
  nodeFl.bumpTreeRev()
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
  const ids = dedupeOrder(snap.selectedIds.map(nodeFl.aliasNodeId))
  if (!view || ids.length < MIN_PAIR) {
    return
  }
  nodeFl.bumpTreeRev()
  const next = await api.mergeNodes(view.board.id, { nodeIds: ids, targetId: ids[0] })
  store.commitView(next, ids[0] ?? null)
  _armUndo(view.board.id, view)
}

export async function removeSelected(fallbackId: string | null): Promise<void> {
  const snap = store.boardStore.get()
  const view = snap.view
  const ids = dedupeOrder(batch.targetIds(snap.selectedIds, fallbackId).map(nodeFl.aliasNodeId))
  if (!view || ids.length === 0) {
    return
  }
  const prev = view
  const rev = nodeFl.bumpTreeRev()
  store.commitView(nodeFl.dropLocalNodes(view, ids), null)
  _armUndo(view.board.id, prev)
  const realIds = ids.filter((id) => !nodeFl.dropTempNode(id))
  try {
    await seqEach(realIds, (id) => api.dropNode(prev.board.id, id))
  } catch {
    if (nodeFl.isTreeRev(rev)) {
      store.commitView(prev, null)
    }
  }
}

export async function autoGroupBoard(): Promise<boolean> {
  const view = store.boardStore.get().view
  const hasLoose = Boolean(view?.nodes.some((n) => n.parentId === null && n.anchor !== null))
  if (!view || !hasLoose) {
    return false
  }
  nodeFl.bumpTreeRev()
  const next = await api.autoGroup(view.board.id)
  store.boardStore.set({ focusId: null })
  store.commitView(next, null)
  _armUndo(view.board.id, view)
  return true
}

export async function linkRelation(fromId: string, toId: string): Promise<void> {
  const view = store.boardStore.get().view
  const curFrom = nodeFl.aliasNodeId(fromId)
  const curTo = nodeFl.aliasNodeId(toId)
  if (!view || curFrom === curTo || _hasRelEdge(view.edges, curFrom, curTo)) {
    return
  }
  const tempId = edgeFl.nextTempEdge()
  edgeFl.openEdgeFlight(tempId)
  edgeFl.insertLocalEdge({
    id: tempId,
    boardId: view.board.id,
    from: curFrom,
    to: curTo,
    kind: EDGE_KIND.RELATION,
    label: '',
  })
  showUndo(() => {
    void unlinkRelation(tempId)
  })
  await sync.syncRelEdge(view.board.id, tempId, curFrom, curTo)
}

export async function unlinkRelation(edgeId: string): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const targetId = edgeFl.aliasEdgeId(edgeId)
  const removed = edgeFl.dropLocalEdge(targetId)
  if (edgeFl.dropTempEdge(targetId) || !removed) {
    return
  }
  try {
    await api.dropEdge(view.board.id, targetId)
  } catch {
    sync.restoreRelEdge(view.board.id, removed)
  }
}

function _armUndo(boardId: string, prev: BoardView): void {
  showUndo(() => {
    void restoreBoard(boardId, prev)
  })
}

function _hasRelEdge(edges: readonly MapEdge[], fromId: string, toId: string): boolean {
  return edges.some((edge) => edge.kind === EDGE_KIND.RELATION && edge.from === fromId && edge.to === toId)
}
