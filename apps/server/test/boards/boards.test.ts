import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EDGE_KIND, NODE_KIND } from '@easy-rss/shared'
import type { MapNode } from '@easy-rss/shared'
import {
  createBoard,
  editBoard,
  ensureBoard,
  excerptMarks,
  getBoard,
  layoutBoard,
  listBoards,
} from '@/domains/boards/application/boards'
import { addEdge, dropEdge, dropNode } from '@/domains/boards/application/moves'
import { addNode, editNode, getNode, linkCard, unlinkCard } from '@/domains/boards/application/nodes'
import type { NodeDraft } from '@/domains/boards/application/nodes'
import { closeDb } from '@/infra/db'

const NOW = new Date(2026, 0, 15, 9, 0).getTime()

function excerpt(articleId: string, sid: string, extra: Partial<NodeDraft> = {}): NodeDraft {
  return {
    kind: NODE_KIND.EXCERPT,
    text: `Proxy servers sit between clients and origins in ${articleId}.`,
    summary: '',
    anchor: { articleId, pid: 'p1', sid },
    sourceId: `feed-${articleId}`,
    title: `Title of ${articleId}`,
    color: '',
    ...extra,
  }
}

function topic(text: string, extra: Partial<NodeDraft> = {}): NodeDraft {
  return {
    kind: NODE_KIND.TOPIC,
    text,
    summary: '',
    anchor: null,
    sourceId: null,
    title: '',
    color: 'blue',
    ...extra,
  }
}

function spotOf(nodes: MapNode[], id: string): MapNode {
  const node = nodes.find((item) => item.id === id)
  if (!node) {
    throw new Error(`missing node ${id}`)
  }
  return node
}

describe('boards application', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
  })

  afterEach(() => {
    closeDb()
  })

  it('creates one default board on first use and falls back to the latest board', () => {
    const first = listBoards(null, NOW)
    expect(first.boards).toHaveLength(1)
    expect(first.boards[0]).toMatchObject({ name: '', color: 'yellow', nodeCount: 0 })
    expect(listBoards('missing', NOW + 1).currentId).toBe(first.currentId)
    expect(ensureBoard(null, NOW).id).toBe(first.currentId)
    const second = createBoard({ name: 'Research' }, NOW + 2)
    expect(second.color).toBe('green')
    const list = listBoards(first.currentId, NOW + 3)
    expect(list.boards.map((board) => board.id)).toEqual([second.id, first.currentId])
    expect(list.currentId).toBe(first.currentId)
    expect(editBoard(second.id, { color: 'pink' }, NOW + 4)).toMatchObject({ name: 'Research', color: 'pink' })
  })

  it('names an empty board from the first excerpt title, else from the text', () => {
    const board = ensureBoard(null, NOW)
    const saved = addNode(board.id, excerpt('a1', 's1'), NOW)
    expect(saved.board.name).toBe('Title of a1')
    expect(saved.board.nodeCount).toBe(1)
    expect(addNode(board.id, excerpt('a2', 's1'), NOW).board.name).toBe('Title of a1')
    const other = createBoard({}, NOW)
    const named = addNode(other.id, excerpt('a3', 's1', { title: '' }), NOW)
    expect(named.board.name).toBe('Proxy servers sit between clients and')
  })

  it('drops new nodes into the staggered inbox and dedupes the same anchor', () => {
    const board = ensureBoard(null, NOW)
    const one = addNode(board.id, excerpt('a1', 's1'), NOW).node
    const two = addNode(board.id, excerpt('a1', 's2'), NOW).node
    expect(one.inbox && two.inbox).toBe(true)
    expect(Math.abs(two.x - one.x)).toBe(24)
    expect(two.y - one.y).toBe(24)
    const again = addNode(board.id, excerpt('a1', 's1', { text: 'changed' }), NOW)
    expect(again.node.id).toBe(one.id)
    expect(again.edge).toBeNull()
    expect(again.board.nodeCount).toBe(2)
    const placed = addNode(board.id, topic('Free', { x: 900, y: 700 }), NOW).node
    expect(placed).toMatchObject({ inbox: false, x: 900, y: 700 })
    const moved = editNode(board.id, one.id, { x: 600, y: 300 }, NOW)
    expect(moved).toMatchObject({ inbox: false, x: 600, y: 300 })
    expect(editNode(board.id, two.id, { summary: 'note' }, NOW)).toMatchObject({ inbox: true, summary: 'note' })
  })

  it('links nodes across two articles and cascades edges on delete', () => {
    const board = ensureBoard(null, NOW)
    const root = addNode(board.id, topic('Latency'), NOW).node
    const fromA = addNode(board.id, excerpt('a1', 's1', { parentId: root.id }), NOW)
    expect(fromA.edge).toMatchObject({ from: root.id, to: fromA.node.id, kind: EDGE_KIND.CHILD })
    expect(fromA.node.inbox).toBe(false)
    expect(fromA.node.x).toBeGreaterThan(root.x)
    const fromB = addNode(board.id, excerpt('a2', 's7', { parentId: root.id }), NOW)
    expect(fromB.node.x).toBe(fromA.node.x)
    expect(fromB.node.y).toBeGreaterThan(fromA.node.y)
    const relation = addEdge(board.id, { from: fromA.node.id, to: fromB.node.id, kind: EDGE_KIND.RELATION }, NOW)
    expect(addEdge(board.id, { from: fromA.node.id, to: fromB.node.id, kind: EDGE_KIND.RELATION }, NOW).id).toBe(
      relation.id,
    )
    expect(() => addEdge(board.id, { from: root.id, to: root.id }, NOW)).toThrow()
    expect(getBoard(board.id).edges).toHaveLength(3)
    const view = dropNode(board.id, fromA.node.id, NOW)
    expect(view.nodes.map((node) => node.id)).toEqual([root.id, fromB.node.id])
    expect(view.edges).toHaveLength(1)
    expect(view.edges[0]).toMatchObject({ from: root.id, to: fromB.node.id })
    expect(dropEdge(board.id, view.edges[0]?.id ?? '', NOW).edges).toHaveLength(0)
    expect(() => getNode(board.id, fromA.node.id)).toThrow()
  })

  it('lays out a left-to-right tree and leaves inbox nodes alone', () => {
    const board = ensureBoard(null, NOW)
    const inbox = addNode(board.id, excerpt('a9', 's1'), NOW).node
    const root = addNode(board.id, topic('Root', { x: 0, y: 0 }), NOW).node
    const kidA = addNode(board.id, topic('A', { x: 5, y: 5 }), NOW).node
    const kidB = addNode(board.id, topic('B', { x: 5, y: 5 }), NOW).node
    const leaf = addNode(board.id, excerpt('a1', 's1', { x: 1, y: 1 }), NOW).node
    addEdge(board.id, { from: root.id, to: kidA.id }, NOW)
    addEdge(board.id, { from: root.id, to: kidB.id }, NOW)
    addEdge(board.id, { from: kidA.id, to: leaf.id }, NOW)
    addEdge(board.id, { from: kidB.id, to: kidA.id, kind: EDGE_KIND.RELATION }, NOW)
    const { nodes } = layoutBoard(board.id, NOW)
    const [r, a, b, l, i] = [root, kidA, kidB, leaf, inbox].map((node) => spotOf(nodes, node.id))
    expect(i).toMatchObject({ x: inbox.x, y: inbox.y, inbox: true })
    expect(r?.x).toBeLessThan(a?.x ?? 0)
    expect(a?.x).toBe(b?.x)
    expect(a?.x).toBeLessThan(l?.x ?? 0)
    expect(Math.abs((a?.y ?? 0) - (b?.y ?? 0))).toBeGreaterThanOrEqual(150)
    expect(r?.y).toBeGreaterThanOrEqual(Math.min(a?.y ?? 0, b?.y ?? 0))
    expect(r?.y).toBeLessThanOrEqual(Math.max(a?.y ?? 0, b?.y ?? 0))
  })

  it('rejects child cycles and re-parents a node on a new child edge', () => {
    const board = ensureBoard(null, NOW)
    const a = addNode(board.id, topic('A', { x: 0, y: 0 }), NOW).node
    const b = addNode(board.id, topic('B', { x: 0, y: 0 }), NOW).node
    addEdge(board.id, { from: a.id, to: b.id }, NOW)
    expect(() => addEdge(board.id, { from: b.id, to: a.id }, NOW)).toThrow()
    expect(getNode(board.id, b.id).parentId).toBe(a.id)
    const view = layoutBoard(board.id, NOW)
    expect(view.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true)
    const c = addNode(board.id, topic('C', { x: 0, y: 0 }), NOW).node
    addEdge(board.id, { from: c.id, to: b.id }, NOW)
    const parents = getBoard(board.id).edges.filter((edge) => edge.to === b.id)
    expect(parents.map((edge) => edge.from)).toEqual([c.id])
    expect(getNode(board.id, b.id)).toMatchObject({ parentId: c.id, sortOrder: 0 })
  })

  it('links a card to a node and reports excerpt marks with board color', () => {
    const board = ensureBoard(null, NOW)
    const node = addNode(board.id, excerpt('a1', 's3'), NOW).node
    const other = createBoard({ color: 'purple' }, NOW)
    addNode(other.id, { ...excerpt('a1', 's4'), anchor: { articleId: 'a1', pid: 'p2' } }, NOW)
    expect(linkCard(board.id, node.id, 'card-1', NOW).cardId).toBe('card-1')
    expect(getNode(board.id, node.id).cardId).toBe('card-1')
    unlinkCard('card-1', NOW + 1)
    expect(getNode(board.id, node.id)).toMatchObject({ cardId: null, updatedAt: NOW + 1 })
    expect(excerptMarks('a1')).toEqual([
      { pid: 'p1', sid: 's3', nodeId: node.id, boardId: board.id, color: 'yellow' },
      expect.objectContaining({ pid: 'p2', sid: null, boardId: other.id, color: 'purple' }),
    ])
    expect(excerptMarks('a2')).toEqual([])
  })
})
