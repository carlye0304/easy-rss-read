import { randomUUID } from 'node:crypto'
import { NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { BoardView, GroupIn, MapNode } from '@easy-rss/shared'
import { placeNode } from '@/domains/boards/application/moves'
import type { Slot } from '@/domains/boards/application/moves'
import { mustBoard, readView, relayout } from '@/domains/boards/application/view'
import { kidsOf, liftOut, subtreesOf } from '@/domains/boards/domain/tree'
import { insertNode, readNodes } from '@/domains/boards/infrastructure/node-rows'
import { withTx } from '@/infra/db'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

// 新建分组 / 文章框架节点时可定制的部分
export interface TopicSeed {
  cardTitle: string
  title: string
  color: string
  tagColor: string
  sourceId: string | null
  isFrame: boolean
}

const GROUP_TITLE = 'Group'
const PICK_MIN = 2

// 多选成组：在第一个选中节点的位置新建主题 / 框架父节点，选中节点按选择顺序成为它的子节点
export function groupNodes(boardId: string, input: GroupIn, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    const nodes = readNodes(boardId)
    const picked = pickNodes(nodes, input.nodeIds)
    const head = picked[0] ?? _missing()
    const seed: TopicSeed = {
      cardTitle: input.title || GROUP_TITLE,
      title: '',
      color: '',
      tagColor: input.tagColor ?? '',
      sourceId: null,
      isFrame: input.isFrame ?? true,
    }
    const group = addTopic(head, seed, _groupSlot(nodes, picked, head), now)
    for (const [index, node] of picked.entries()) {
      placeNode(boardId, node.id, { parentId: group.id, index }, now)
    }
    relayout(boardId, now)
    return readView(boardId)
  })
}

// 按文章一键归组：根上的散落摘录（含收件区）按 articleId 挂进同名文章框架，框架已有就复用
export function autoGroup(boardId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    const nodes = readNodes(boardId)
    for (const [articleId, list] of _byArticle(kidsOf(nodes, null))) {
      const frameId = _frameFor(nodes, articleId, list, now)
      for (const node of list) {
        placeNode(boardId, node.id, { parentId: frameId }, now)
      }
    }
    relayout(boardId, now)
    return readView(boardId)
  })
}

// 去重后至少 2 个，且都属于当前画板
export function pickNodes(nodes: MapNode[], ids: string[]): MapNode[] {
  const unique = [...new Set(ids)]
  if (unique.length < PICK_MIN) {
    fail(ERR_CODE.BAD_INPUT, 'Pick at least two nodes', HTTP_STATUS.BAD_INPUT)
  }
  return unique.map((id) => nodes.find((node) => node.id === id) ?? _missing())
}

// 新主题节点先放在 near 的位置，再挂到 slot
export function addTopic(near: MapNode, seed: TopicSeed, slot: Slot, now: number): MapNode {
  const topic: MapNode = {
    ...seed,
    id: randomUUID(),
    boardId: near.boardId,
    kind: NODE_KIND.TOPIC,
    text: '',
    summary: '',
    anchor: null,
    x: near.x,
    y: near.y,
    w: null,
    h: null,
    shape: NODE_SHAPE.CARD,
    free: false,
    cardId: null,
    inbox: false,
    parentId: null,
    sortOrder: 0,
    collapsed: false,
    note: '',
    extras: [],
    createdAt: now,
    updatedAt: now,
  }
  insertNode(topic)
  placeNode(near.boardId, topic.id, slot, now)
  return topic
}

// 分组节点挂在首个选中节点的父节点下、排在它前面；那个父节点本身被选中（或在选中子树里）时继续往上找
function _groupSlot(nodes: MapNode[], picked: MapNode[], head: MapNode): Slot {
  const covered = subtreesOf(
    nodes,
    picked.map((node) => node.id),
  )
  const parentId = liftOut(nodes, head.parentId, covered)
  if (parentId !== head.parentId) {
    return { parentId }
  }
  return { parentId, index: kidsOf(nodes, parentId).findIndex((node) => node.id === head.id) }
}

function _frameFor(nodes: MapNode[], articleId: string, list: MapNode[], now: number): string {
  const found = nodes.find((node) => node.isFrame && node.kind === NODE_KIND.TOPIC && node.sourceId === articleId)
  if (found) {
    return found.id
  }
  const head = list[0] ?? _missing()
  const seed: TopicSeed = {
    cardTitle: head.title || articleId,
    title: head.title,
    color: head.color,
    tagColor: '',
    sourceId: articleId,
    isFrame: true,
  }
  return addTopic(head, seed, { parentId: null }, now).id
}

function _byArticle(nodes: MapNode[]): Map<string, MapNode[]> {
  const groups = new Map<string, MapNode[]>()
  for (const node of nodes) {
    const id = node.anchor?.articleId
    if (id) {
      groups.set(id, [...(groups.get(id) ?? []), node])
    }
  }
  return groups
}

function _missing(): never {
  return fail(ERR_CODE.NOT_FOUND, 'Node not found', HTTP_STATUS.NOT_FOUND)
}
