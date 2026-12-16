import { NODE_KIND } from '@easy-rss/shared'
import type { BoardView, MapNode } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { saveCard } from '@/api/study'
import * as batch from '@/domain/tree/batch'
import type { CardJob } from '@/domain/tree/batch'
import * as store from '@/store/board-store'
import { bumpTreeRev } from '@/store/canvas/node-flight'
import { loadReview } from '@/store/review-store'

export async function seqEach<T, R>(
  items: readonly T[],
  run: (item: T) => Promise<R>,
): Promise<void> {
  await items.reduce<Promise<void>>(
    (chain, item) => chain.then(async () => {
      await run(item)
    }),
    Promise.resolve(),
  )
}

export async function runCardJobs(boardId: string, jobs: readonly CardJob[]): Promise<number> {
  await seqEach(jobs, (job) => _oneCardJob(boardId, job))
  if (jobs.length > 0) {
    await loadReview()
  }
  return jobs.length
}

export async function restoreBoard(boardId: string, prev: BoardView): Promise<void> {
  bumpTreeRev()
  store.commitView(prev, null)
  const cur = await api.fetchBoard(boardId)
  await seqEach(batch.staleDropIds(prev, cur), (id) => api.dropNode(boardId, id).catch(() => null))
  const mid = await api.fetchBoard(boardId)
  const missing = batch.missingTopDown(prev.nodes, new Set(mid.nodes.map((n) => n.id)))
  const idMap = new Map<string, string>()
  await seqEach(missing, async (node) => {
    const saved = await api.addNode(boardId, batch.toNodeIn(node, idMap))
    idMap.set(node.id, saved.node.id)
    await _remergeExtras(boardId, saved.node.id, node)
  })
  await seqEach(batch.buildMoveJobs(prev.nodes, idMap), (job) =>
    api.moveNode(boardId, job.id, job.slot).catch(() => null),
  )
  await Promise.all(
    batch.buildRelInputs(prev, idMap).map((edge) => api.addEdge(boardId, edge).catch(() => null)),
  )
  store.commitView(await api.fetchBoard(boardId), null)
}

async function _oneCardJob(boardId: string, job: CardJob): Promise<void> {
  if (job.nodeId) {
    await store.cardFromNode(job.nodeId)
    return
  }
  if (job.sid && boardId) {
    await saveCard({ articleId: job.articleId, sid: job.sid })
  }
}

async function _remergeExtras(boardId: string, targetId: string, orig: MapNode): Promise<void> {
  if (orig.extras.length === 0) {
    return
  }
  const extraIds: string[] = []
  await seqEach(orig.extras, async (extra) => {
    const temp = await api.addNode(boardId, {
      kind: extra.anchor ? NODE_KIND.EXCERPT : NODE_KIND.TOPIC,
      text: extra.text,
      ...(extra.anchor ? { anchor: extra.anchor } : { x: orig.x, y: orig.y }),
    })
    extraIds.push(temp.node.id)
  })
  await api.mergeNodes(boardId, { nodeIds: [targetId, ...extraIds], targetId })
}
