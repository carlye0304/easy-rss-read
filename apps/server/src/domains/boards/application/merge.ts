import { EDGE_KIND } from '@easy-rss/shared'
import type { BoardView, MapNode, MergeIn, MergedItem } from '@easy-rss/shared'
import { pickNodes } from '@/domains/boards/application/groups'
import { placeNode } from '@/domains/boards/application/moves'
import { mustBoard, mustNode, readView, relayout } from '@/domains/boards/application/view'
import { kidsOf, liftOut, subtreesOf } from '@/domains/boards/domain/tree'
import { deleteEdge, deleteNodeEdges, findEdge, insertEdge, readEdges } from '@/domains/boards/infrastructure/edge-rows'
import { deleteNode, readNodes, updateNode } from '@/domains/boards/infrastructure/node-rows'
import { withTx } from '@/infra/db'

const NOTE_JOIN = '\n'

// 合并卡片：其余节点的原文 / 回跳位置 / 来源标题与色追加进目标节点 extras，子节点改挂到目标下，
// 关联边改指目标，然后删掉被合并节点；targetId 省略 = 第一个节点
export function mergeNodes(boardId: string, input: MergeIn, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    const nodes = readNodes(boardId)
    const ids = input.targetId ? [input.targetId, ...input.nodeIds] : input.nodeIds
    const [target, ...sources] = pickNodes(nodes, ids)
    if (!target) {
      return readView(boardId)
    }
    const gone = new Set(sources.map((node) => node.id))
    _keepTarget(nodes, target, gone, now)
    _adoptKids(nodes, target, sources, now)
    _absorb(mustNode(boardId, target.id), sources, now)
    _moveRelations(boardId, gone, target.id, now)
    for (const source of sources) {
      deleteNodeEdges(source.id)
      deleteNode(source.id)
    }
    relayout(boardId, now)
    return readView(boardId)
  })
}

// 目标节点若长在被合并节点的子树里，先把它挪到这些子树外最近的祖先下，避免改挂子节点时成环
function _keepTarget(nodes: MapNode[], target: MapNode, gone: Set<string>, now: number): void {
  const covered = subtreesOf(nodes, [...gone])
  if (!covered.has(target.id)) {
    return
  }
  placeNode(target.boardId, target.id, { parentId: liftOut(nodes, target.parentId, covered) }, now)
}

// 被合并节点的子节点（本身不被合并的）按原顺序排到目标节点现有子节点之后
function _adoptKids(nodes: MapNode[], target: MapNode, sources: MapNode[], now: number): void {
  const kids = sources
    .flatMap((source) => kidsOf(nodes, source.id))
    .filter((kid) => kid.id !== target.id && !sources.some((source) => source.id === kid.id))
  for (const kid of kids) {
    placeNode(target.boardId, kid.id, { parentId: target.id }, now)
  }
}

function _absorb(target: MapNode, sources: MapNode[], now: number): void {
  const extras = [...target.extras, ...sources.flatMap((node) => [_itemOf(node), ...node.extras])]
  const note = [target.note, ...sources.map((node) => node.note)].filter(Boolean).join(NOTE_JOIN)
  const cardId = target.cardId ?? sources.find((node) => node.cardId)?.cardId ?? null
  updateNode({
    ...target,
    extras,
    note,
    cardId,
    updatedAt: now,
  })
}

function _itemOf(node: MapNode): MergedItem {
  return {
    text: node.text || node.cardTitle,
    anchor: node.anchor,
    title: node.title,
    color: node.color,
  }
}

// 关联边两端里被合并的节点换成目标节点；变成自环或与已有边重复的直接丢弃
function _moveRelations(boardId: string, gone: Set<string>, targetId: string, now: number): void {
  const edges = readEdges(boardId).filter(
    (edge) => edge.kind === EDGE_KIND.RELATION && (gone.has(edge.from) || gone.has(edge.to)),
  )
  for (const edge of edges) {
    const from = gone.has(edge.from) ? targetId : edge.from
    const to = gone.has(edge.to) ? targetId : edge.to
    deleteEdge(boardId, edge.id)
    const next = { ...edge, from, to }
    if (from !== to && !findEdge(next)) {
      insertEdge(next, now)
    }
  }
}
