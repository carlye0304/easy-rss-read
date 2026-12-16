import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EDGE_KIND, NODE_KIND } from '@easy-rss/shared'
import type { BoardView, MapNode } from '@easy-rss/shared'
import { addArticle, dropArticle } from '@/domains/boards/application/arts'
import { ensureBoard, getBoard, layoutBoard } from '@/domains/boards/application/boards'
import { autoGroup, groupNodes } from '@/domains/boards/application/groups'
import { mergeNodes } from '@/domains/boards/application/merge'
import { addEdge, dropNode, moveNode } from '@/domains/boards/application/moves'
import { addNode, editNode, getNode } from '@/domains/boards/application/nodes'
import type { NodeDraft } from '@/domains/boards/application/nodes'
import { closeDb } from '@/infra/db'

const NOW = new Date(2026, 0, 15, 9, 0).getTime()

function excerpt(articleId: string, sid: string, extra: Partial<NodeDraft> = {}): NodeDraft {
  return {
    kind: NODE_KIND.EXCERPT,
    text: `Sentence ${sid} of ${articleId}.`,
    summary: '',
    anchor: { articleId, pid: 'p1', sid },
    sourceId: `feed-${articleId}`,
    title: `Title of ${articleId}`,
    color: `color-${articleId}`,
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
    color: '',
    ...extra,
  }
}

function find(view: BoardView, id: string): MapNode {
  const node = view.nodes.find((item) => item.id === id)
  if (!node) {
    throw new Error(`missing node ${id}`)
  }
  return node
}

function kidIds(view: BoardView, parentId: string | null): string[] {
  return view.nodes
    .filter((node) => node.parentId === parentId)
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .map((node) => node.id)
}

function childEdges(view: BoardView): string[] {
  return view.edges
    .filter((edge) => edge.kind === EDGE_KIND.CHILD)
    .map((edge) => `${edge.from}>${edge.to}`)
    .toSorted()
}

describe('MarginNote study set and hierarchy', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
  })

  afterEach(() => {
    closeDb()
  })

  it('collects excerpted articles into the study set and keeps nodes when an article leaves', () => {
    const board = ensureBoard(null, NOW)
    addNode(board.id, excerpt('a1', 's1'), NOW)
    const saved = addNode(board.id, excerpt('a1', 's2'), NOW + 1)
    expect(saved.board.artCount).toBe(1)
    addArticle(board.id, 'a2', NOW + 2)
    const view = addArticle(board.id, 'a1', NOW + 3)
    expect(view.articles.map((art) => [art.id, art.count, art.title])).toEqual([
      ['a1', 2, 'Title of a1'],
      ['a2', 0, ''],
    ])
    expect(view.articles[0]?.addedAt).toBe(NOW)
    const left = dropArticle(board.id, 'a1', NOW + 4)
    expect(left.articles.map((art) => art.id)).toEqual(['a2'])
    expect(left.board.artCount).toBe(1)
    expect(left.nodes).toHaveLength(2)
    expect(() => addArticle('missing', 'a1', NOW)).toThrow()
  })

  it('grows excerpts under a chosen parent at the requested index and lays the tree out', () => {
    const board = ensureBoard(null, NOW)
    const root = addNode(board.id, topic('Root'), NOW).node
    const one = addNode(board.id, excerpt('a1', 's1', { parentId: root.id }), NOW).node
    const two = addNode(board.id, excerpt('a1', 's2', { parentId: root.id }), NOW).node
    const first = addNode(board.id, excerpt('a2', 's1', { parentId: root.id, sortOrder: 0 }), NOW)
    expect(first.edge).toMatchObject({ from: root.id, to: first.node.id, kind: EDGE_KIND.CHILD })
    const view = getBoard(board.id)
    expect(kidIds(view, root.id)).toEqual([first.node.id, one.id, two.id])
    expect(find(view, root.id).inbox).toBe(false)
    const ys = kidIds(view, root.id).map((id) => find(view, id).y)
    expect(ys).toEqual(ys.toSorted((a, b) => a - b))
    expect(find(view, one.id).x).toBeGreaterThan(find(view, root.id).x)
    expect(view.articles.map((art) => art.id)).toEqual(['a1', 'a2'])
  })

  it('moves nodes into children, reorders siblings, refuses cycles and promotes to root', () => {
    const board = ensureBoard(null, NOW)
    const a = addNode(board.id, topic('A'), NOW).node
    const b = addNode(board.id, topic('B'), NOW).node
    const c = addNode(board.id, topic('C'), NOW).node
    moveNode(board.id, b.id, { parentId: a.id }, NOW)
    let view = moveNode(board.id, c.id, { parentId: a.id, index: 0 }, NOW)
    expect(kidIds(view, a.id)).toEqual([c.id, b.id])
    expect(childEdges(view)).toEqual([`${a.id}>${b.id}`, `${a.id}>${c.id}`].toSorted())
    expect(view.nodes.every((node) => !node.inbox)).toBe(true)
    view = moveNode(board.id, b.id, { parentId: a.id, index: 0 }, NOW)
    expect(kidIds(view, a.id)).toEqual([b.id, c.id])
    expect(() => moveNode(board.id, a.id, { parentId: c.id }, NOW)).toThrow()
    expect(() => moveNode(board.id, a.id, { parentId: a.id }, NOW)).toThrow()
    expect(() => moveNode(board.id, a.id, { parentId: 'nope' }, NOW)).toThrow()
    view = moveNode(board.id, c.id, { parentId: null, index: 0 }, NOW)
    expect(kidIds(view, null)).toEqual([c.id, a.id])
    expect(kidIds(view, a.id)).toEqual([b.id])
    expect(childEdges(view)).toEqual([`${a.id}>${b.id}`])
  })

  it('edits card fields, re-parents via patch and collapses subtrees out of the layout', () => {
    const board = ensureBoard(null, NOW)
    const root = addNode(board.id, topic('Root'), NOW).node
    const kid = addNode(board.id, topic('Kid', { parentId: root.id }), NOW).node
    const twin = addNode(board.id, topic('Twin', { parentId: root.id }), NOW).node
    const other = addNode(board.id, topic('Other', { x: 0, y: 0 }), NOW).node
    layoutBoard(board.id, NOW)
    const edited = editNode(board.id, kid.id, { cardTitle: 'Key', note: 'mine', tagColor: 'red' }, NOW)
    expect(edited).toMatchObject({ cardTitle: 'Key', note: 'mine', tagColor: 'red', parentId: root.id })
    const before = getNode(board.id, other.id).y
    editNode(board.id, root.id, { collapsed: true }, NOW)
    expect(getNode(board.id, other.id).y).toBeLessThan(before)
    expect(editNode(board.id, other.id, { parentId: root.id, sortOrder: 0 }, NOW).parentId).toBe(root.id)
    expect(kidIds(getBoard(board.id), root.id)).toEqual([other.id, kid.id, twin.id])
    expect(editNode(board.id, other.id, { parentId: null }, NOW).parentId).toBeNull()
    expect(() => editNode(board.id, root.id, { parentId: kid.id }, NOW)).toThrow()
  })

  it('groups picked nodes under a new frame placed where the first one stood', () => {
    const board = ensureBoard(null, NOW)
    const root = addNode(board.id, topic('Root'), NOW).node
    const [x, y, z] = ['X', 'Y', 'Z'].map((name) => addNode(board.id, topic(name, { parentId: root.id }), NOW).node)
    if (!x || !y || !z) {
      throw new Error('setup failed')
    }
    const view = groupNodes(board.id, { nodeIds: [y.id, z.id], title: 'Pair', tagColor: 'blue' }, NOW)
    const group = view.nodes.find((node) => node.cardTitle === 'Pair')
    expect(group).toMatchObject({ kind: NODE_KIND.TOPIC, isFrame: true, tagColor: 'blue', parentId: root.id })
    expect(kidIds(view, root.id)).toEqual([x.id, group?.id])
    expect(kidIds(view, group?.id ?? '')).toEqual([y.id, z.id])
    const nested = groupNodes(board.id, { nodeIds: [root.id, x.id], isFrame: false }, NOW)
    const outer = nested.nodes.find((node) => node.cardTitle === 'Group')
    expect(outer).toMatchObject({ isFrame: false, parentId: null })
    expect(find(nested, root.id).parentId).toBe(outer?.id)
    expect(() => groupNodes(board.id, { nodeIds: [x.id, x.id] }, NOW)).toThrow()
    expect(() => groupNodes(board.id, { nodeIds: [x.id, 'ghost'] }, NOW)).toThrow()
  })

  it('merges cross-article excerpts into one card keeping every jump-back anchor', () => {
    const board = ensureBoard(null, NOW)
    const target = addNode(board.id, excerpt('a1', 's1'), NOW).node
    const src = addNode(board.id, excerpt('a2', 's1', { note: 'why' }), NOW).node
    const kid = addNode(board.id, topic('Kid', { parentId: src.id }), NOW).node
    const far = addNode(board.id, topic('Far'), NOW).node
    addEdge(board.id, { from: far.id, to: src.id, kind: EDGE_KIND.RELATION }, NOW)
    const view = mergeNodes(board.id, { nodeIds: [src.id], targetId: target.id }, NOW)
    expect(view.nodes.some((node) => node.id === src.id)).toBe(false)
    const merged = find(view, target.id)
    expect(merged.extras).toEqual([
      { text: src.text, anchor: { articleId: 'a2', pid: 'p1', sid: 's1' }, title: 'Title of a2', color: 'color-a2' },
    ])
    expect(merged.note).toBe('why')
    expect(find(view, kid.id).parentId).toBe(target.id)
    expect(view.edges.find((edge) => edge.kind === EDGE_KIND.RELATION)).toMatchObject({ from: far.id, to: target.id })
    expect(view.articles.find((art) => art.id === 'a2')?.count).toBe(1)
    const again = mergeNodes(board.id, { nodeIds: [target.id, far.id] }, NOW)
    expect(find(again, target.id).extras).toHaveLength(2)
    expect(again.edges.filter((edge) => edge.kind === EDGE_KIND.RELATION)).toHaveLength(0)
  })

  it('lifts a merge target out of a merged subtree and lifts children of a dropped node', () => {
    const board = ensureBoard(null, NOW)
    const top = addNode(board.id, topic('Top'), NOW).node
    const src = addNode(board.id, topic('Src', { parentId: top.id }), NOW).node
    const mid = addNode(board.id, topic('Mid', { parentId: src.id }), NOW).node
    const deep = addNode(board.id, topic('Deep', { parentId: mid.id }), NOW).node
    const view = mergeNodes(board.id, { nodeIds: [deep.id, src.id] }, NOW)
    expect(find(view, deep.id).parentId).toBe(top.id)
    expect(find(view, mid.id).parentId).toBe(deep.id)
    const after = dropNode(board.id, deep.id, NOW)
    expect(find(after, mid.id).parentId).toBe(top.id)
    expect(childEdges(after)).toEqual([`${top.id}>${mid.id}`])
  })

  it('auto-groups loose excerpts per article into reusable article frames', () => {
    const board = ensureBoard(null, NOW)
    const a1 = addNode(board.id, excerpt('a1', 's1'), NOW).node
    const a2 = addNode(board.id, excerpt('a2', 's1'), NOW).node
    const a1b = addNode(board.id, excerpt('a1', 's2', { x: 10, y: 10 }), NOW).node
    const kept = addNode(board.id, topic('Mine'), NOW).node
    const placed = addNode(board.id, excerpt('a2', 's2', { parentId: kept.id }), NOW).node
    const view = autoGroup(board.id, NOW)
    const frames = view.nodes.filter((node) => node.isFrame)
    expect(frames.map((node) => [node.sourceId, node.cardTitle, node.color])).toEqual([
      ['a1', 'Title of a1', 'color-a1'],
      ['a2', 'Title of a2', 'color-a2'],
    ])
    expect(kidIds(view, frames[0]?.id ?? '')).toEqual([a1.id, a1b.id])
    expect(kidIds(view, frames[1]?.id ?? '')).toEqual([a2.id])
    expect(find(view, placed.id).parentId).toBe(kept.id)
    expect(view.nodes.every((node) => !node.inbox)).toBe(true)
    const late = addNode(board.id, excerpt('a1', 's3'), NOW).node
    const again = autoGroup(board.id, NOW)
    expect(again.nodes.filter((node) => node.isFrame)).toHaveLength(2)
    expect(find(again, late.id).parentId).toBe(frames[0]?.id)
  })
})
