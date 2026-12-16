import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EDGE_KIND, INK_SCOPE, INK_TOOL, NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { Board, BoardView, InkList, InkStroke, MapEdge, MapNode, NodeSaved } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { hitRelEdge } from '@/components/board/live/boardStrokePaint'
import { LAYER_DIR } from '@/domain/board'
import { DRAW_MODE } from '@/domain/ink'
import { TOPIC_PLACE } from '@/domain/tree/batch'
import { buildRelEdges } from '@/domain/tree/viewport'
import { layoutForest } from '@/domain/tree/layout'
import * as ops from '@/store/board-ops'
import { boardStore, selectNode } from '@/store/board-store'
import * as freeOps from '@/store/canvas/canvas-ops'
import { eraseInkStroke, inkKey, inkStore, saveInkStroke } from '@/store/canvas/ink-store'

interface Deferred<T> {
  readonly promise: Promise<T>
  readonly resolve: (val: T) => void
  readonly reject: (err: Error) => void
}

function defer<T>(): Deferred<T> {
  let resolve!: (val: T) => void
  let reject!: (err: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeBoard(nodeCount = 2): Board {
  return {
    id: 'b1',
    name: 'Canvas Perf',
    color: 'green',
    nodeCount,
    artCount: 0,
    createdAt: 1,
    updatedAt: 1,
  }
}

function makeNode(id: string, extra: Partial<MapNode> = {}): MapNode {
  return {
    id,
    boardId: 'b1',
    kind: NODE_KIND.TOPIC,
    text: '',
    summary: '',
    color: '',
    anchor: null,
    sourceId: null,
    title: '',
    x: 0,
    y: 0,
    w: 180,
    h: 72,
    shape: NODE_SHAPE.CARD,
    free: true,
    cardId: null,
    inbox: false,
    parentId: null,
    sortOrder: 0,
    collapsed: false,
    cardTitle: `Card ${id}`,
    note: '',
    tagColor: 'yellow',
    isFrame: false,
    extras: [],
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  }
}

function seedBoard(nodes: readonly MapNode[], edges: readonly MapEdge[] = []): BoardView {
  const view: BoardView = {
    board: makeBoard(nodes.length),
    nodes: [...nodes],
    edges: [...edges],
    articles: [],
  }
  boardStore.set({
    boards: [view.board],
    board: view.board,
    view,
    selectedId: null,
    selectedIds: [],
    multi: false,
    focusId: null,
    mountId: null,
    pulseId: null,
    pulseSeq: 0,
  })
  return view
}

describe('0ms optimistic board & canvas mutations under simulated 500ms RTT', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    inkStore.set({ mode: DRAW_MODE.SELECT, shape: null, buckets: {} })
  })

  it('inserts relation edge at 0ms, swaps tempId without fetchBoard, and forwards in-flight label edit', async () => {
    seedBoard([makeNode('n1', { x: 40, y: 80 }), makeNode('n2', { x: 340, y: 80, sortOrder: 1 })])
    const postEdge = defer<MapEdge>()
    const addSpy = vi.spyOn(api, 'addEdge').mockReturnValue(postEdge.promise)
    const editSpy = vi.spyOn(api, 'editEdge').mockImplementation(async (_b, _e, label) => ({
      ...boardStore.get().view!,
      edges: boardStore.get().view!.edges.map((item) => ({ ...item, label })),
    }))
    const fetchSpy = vi.spyOn(api, 'fetchBoard')

    const linking = ops.linkRelation('n1', 'n2')

    // 0ms: temporary relation edge is immediately present before POST /edges resolves
    const midEdges = boardStore.get().view?.edges ?? []
    expect(midEdges).toHaveLength(1)
    const tempEdgeId = midEdges[0]!.id
    expect(tempEdgeId.startsWith('tmp-edge-')).toBe(true)

    // User edits label on the temp edge BEFORE POST /edges returns
    const editing = freeOps.saveEdgeLabel(tempEdgeId, 'causes')
    expect(boardStore.get().view?.edges[0]?.label).toBe('causes')
    expect(editSpy).not.toHaveBeenCalled()

    // Server resolves 500ms later with empty initial label
    postEdge.resolve({
      id: 'edge-real-1',
      boardId: 'b1',
      from: 'n1',
      to: 'n2',
      kind: EDGE_KIND.RELATION,
      label: '',
    })
    await Promise.all([linking, editing])

    expect(addSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(editSpy).toHaveBeenCalledWith('b1', 'edge-real-1', 'causes')
    expect(boardStore.get().view?.edges).toEqual([
      {
        id: 'edge-real-1',
        boardId: 'b1',
        from: 'n1',
        to: 'n2',
        kind: EDGE_KIND.RELATION,
        label: 'causes',
      },
    ])

    // Stale UI closure still holding tempEdgeId after settle maps seamlessly to edge-real-1
    const dropSpy = vi.spyOn(api, 'dropEdge').mockResolvedValue(boardStore.get().view!)
    const dropping = ops.unlinkRelation(tempEdgeId)
    expect(boardStore.get().view?.edges).toHaveLength(0)
    await dropping
    expect(dropSpy).toHaveBeenCalledWith('b1', 'edge-real-1')
  })

  it('auto-drops server edge if user deletes temp edge while POST /edges is still in flight', async () => {
    seedBoard([makeNode('n1'), makeNode('n2', { x: 300, sortOrder: 1 })])
    const postEdge = defer<MapEdge>()
    vi.spyOn(api, 'addEdge').mockReturnValue(postEdge.promise)
    const dropSpy = vi.spyOn(api, 'dropEdge').mockResolvedValue(boardStore.get().view!)

    const linking = ops.linkRelation('n1', 'n2')
    const tempId = boardStore.get().view!.edges[0]!.id
    await ops.unlinkRelation(tempId)
    expect(boardStore.get().view?.edges).toHaveLength(0)

    postEdge.resolve({
      id: 'edge-real-2',
      boardId: 'b1',
      from: 'n1',
      to: 'n2',
      kind: EDGE_KIND.RELATION,
      label: '',
    })
    await linking

    expect(boardStore.get().view?.edges).toHaveLength(0)
    expect(dropSpy).toHaveBeenCalledWith('b1', 'edge-real-2')
  })

  it('preserves in-flight drag & shape edits on tmp-node-* without snap-back or 404 when addNode settles', async () => {
    seedBoard([makeNode('n1')])
    const postNode = defer<NodeSaved>()
    vi.spyOn(api, 'addNode').mockReturnValue(postNode.promise)
    const editSpy = vi.spyOn(api, 'editNode').mockImplementation(async (_b, id, patch) => ({
      ...boardStore.get().view!.nodes.find((n) => n.id === id)!,
      ...patch,
    } as MapNode))

    const creating = freeOps.addDrawnShape(NODE_SHAPE.RECT, { x: 100, y: 120, w: 160, h: 90 })
    const tempNode = boardStore.get().view!.nodes.find((n) => n.id !== 'n1')!
    expect(tempNode).toBeDefined()

    // Within 500ms window: user drags temp shape to (420, 260) and switches shape to DIAMOND
    await freeOps.placeFreeNode(tempNode.id, 420, 260)
    await freeOps.setNodeShape(tempNode.id, NODE_SHAPE.DIAMOND)
    expect(editSpy).not.toHaveBeenCalled()

    // Server returns initial 500ms-old node at (100, 120, RECT)
    postNode.resolve({
      board: makeBoard(2),
      node: makeNode('node-real-9', { x: 100, y: 120, w: 160, h: 90, shape: NODE_SHAPE.RECT }),
      edge: null,
    })
    const realId = await creating
    expect(realId).toBe('node-real-9')

    const settled = boardStore.get().view!.nodes.find((n) => n.id === 'node-real-9')!
    expect(settled.x).toBe(420)
    expect(settled.y).toBe(260)
    expect(settled.shape).toBe(NODE_SHAPE.DIAMOND)
    expect(editSpy).toHaveBeenCalledWith(
      'b1',
      'node-real-9',
      expect.objectContaining({ x: 420, y: 260, shape: NODE_SHAPE.DIAMOND }),
    )
  })

  it('creates topic at 0ms unfolding collapsed parent and removes nodes at 0ms promoting children without fetchBoard', async () => {
    const root = makeNode('root', { free: false, collapsed: true })
    const mid = makeNode('mid', { free: false, parentId: 'root', sortOrder: 0 })
    const leaf = makeNode('leaf', { free: false, parentId: 'mid', sortOrder: 0 })
    seedBoard(
      [root, mid, leaf],
      [{ id: 'e-rel', boardId: 'b1', from: 'mid', to: 'leaf', kind: EDGE_KIND.RELATION, label: 'rel' }],
    )
    const fetchSpy = vi.spyOn(api, 'fetchBoard')
    const postTopic = defer<NodeSaved>()
    vi.spyOn(api, 'addNode').mockReturnValue(postTopic.promise)
    vi.spyOn(api, 'editNode').mockImplementation(async (_b, id, patch) => makeNode(id, patch as Partial<MapNode>))

    const creating = ops.createTopic({
      place: TOPIC_PLACE.CHILD,
      refId: 'root',
      title: 'Instant Child',
      note: '0ms',
      tagColor: 'blue',
    })

    // 0ms: parent unfolded + optimistic child already in store & selected
    const afterCreate = boardStore.get().view!
    expect(afterCreate.nodes.find((n) => n.id === 'root')?.collapsed).toBe(false)
    const tempTopic = afterCreate.nodes.find((n) => n.cardTitle === 'Instant Child')!
    expect(tempTopic).toBeDefined()
    expect(tempTopic.parentId).toBe('root')
    expect(boardStore.get().selectedId).toBe(tempTopic.id)

    postTopic.resolve({
      board: makeBoard(4),
      node: makeNode('topic-real-1', {
        free: false,
        parentId: 'root',
        sortOrder: 1,
        cardTitle: 'Instant Child',
        note: '0ms',
        tagColor: 'blue',
      }),
      edge: { id: 'e-child', boardId: 'b1', from: 'root', to: 'topic-real-1', kind: EDGE_KIND.CHILD, label: '' },
    })
    await creating
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(boardStore.get().selectedId).toBe('topic-real-1')

    // Now select and delete 'mid' at 0ms: 'leaf' is immediately promoted to 'root' at index 0 and 'e-rel' is dropped
    selectNode('mid', false)
    const dropDef = defer<BoardView>()
    vi.spyOn(api, 'dropNode').mockReturnValue(dropDef.promise)
    const removing = ops.removeSelected(null)

    const afterDrop = boardStore.get().view!
    expect(afterDrop.nodes.some((n) => n.id === 'mid')).toBe(false)
    expect(afterDrop.nodes.find((n) => n.id === 'leaf')?.parentId).toBe('root')
    expect(afterDrop.nodes.find((n) => n.id === 'leaf')?.sortOrder).toBe(0)
    expect(afterDrop.edges.some((e) => e.id === 'e-rel')).toBe(false)

    dropDef.resolve(afterDrop)
    await removing
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('gates concurrent setNodeShape and moveNodeLayer against out-of-order slow responses', async () => {
    seedBoard([
      makeNode('a', { sortOrder: 0, shape: NODE_SHAPE.CARD }),
      makeNode('b', { sortOrder: 1 }),
      makeNode('c', { sortOrder: 2 }),
    ])
    const slowShape = defer<MapNode>()
    const fastShape = defer<MapNode>()
    vi.spyOn(api, 'editNode')
      .mockReturnValueOnce(slowShape.promise)
      .mockReturnValueOnce(fastShape.promise)

    const p1 = freeOps.setNodeShape('a', NODE_SHAPE.RECT)
    const p2 = freeOps.setNodeShape('a', NODE_SHAPE.PILL)
    expect(boardStore.get().view!.nodes.find((n) => n.id === 'a')?.shape).toBe(NODE_SHAPE.PILL)

    fastShape.resolve(makeNode('a', { sortOrder: 0, shape: NODE_SHAPE.PILL }))
    await p2
    // Slow response arrives late with old RECT shape: must NOT overwrite PILL!
    slowShape.resolve(makeNode('a', { sortOrder: 0, shape: NODE_SHAPE.RECT }))
    await p1
    expect(boardStore.get().view!.nodes.find((n) => n.id === 'a')?.shape).toBe(NODE_SHAPE.PILL)

    // Consecutive layer moves: pressing ] twice moves 'a' from 0 -> 1 -> 2 immediately; slow first response must not snap it back to 1
    const slowMove = defer<BoardView>()
    const fastMove = defer<BoardView>()
    vi.spyOn(api, 'moveNode')
      .mockReturnValueOnce(slowMove.promise)
      .mockReturnValueOnce(fastMove.promise)

    const m1 = freeOps.moveNodeLayer('a', LAYER_DIR.UP)
    const m2 = freeOps.moveNodeLayer('a', LAYER_DIR.UP)
    expect(boardStore.get().view!.nodes.find((n) => n.id === 'a')?.sortOrder).toBe(2)

    fastMove.resolve(boardStore.get().view!)
    await m2
    const staleView: BoardView = {
      ...boardStore.get().view!,
      nodes: [
        makeNode('b', { sortOrder: 0 }),
        makeNode('a', { sortOrder: 1, shape: NODE_SHAPE.CARD }),
        makeNode('c', { sortOrder: 2 }),
      ],
    }
    slowMove.resolve(staleView)
    await m1
    expect(boardStore.get().view!.nodes.find((n) => n.id === 'a')?.sortOrder).toBe(2)
    expect(boardStore.get().view!.nodes.find((n) => n.id === 'a')?.shape).toBe(NODE_SHAPE.PILL)
  })

  it('prevents erased ink strokes from resurrecting on out-of-order responses and drops in-flight erased ink', async () => {
    const key = inkKey(INK_SCOPE.BOARD, 'b1')
    const post1 = defer<InkStroke>()
    const post2 = defer<InkStroke>()
    vi.spyOn(api, 'postInk')
      .mockReturnValueOnce(post1.promise)
      .mockReturnValueOnce(post2.promise)
    const dropSpy = vi.spyOn(api, 'dropInk')

    const s1 = saveInkStroke(INK_SCOPE.BOARD, 'b1', INK_TOOL.PEN, [[10, 10, 0.5], [20, 20, 0.5]])
    const s2 = saveInkStroke(INK_SCOPE.BOARD, 'b1', INK_TOOL.PEN, [[30, 30, 0.5], [40, 40, 0.5]])

    const mid = inkStore.get().buckets[key] ?? []
    expect(mid).toHaveLength(2)
    // Two strokes in the same millisecond must never collide on temp ID
    expect(mid[0]!.id).not.toBe(mid[1]!.id)

    // Erase the first stroke while postInk is STILL in flight
    await eraseInkStroke(INK_SCOPE.BOARD, 'b1', mid[0]!.id)
    expect(inkStore.get().buckets[key]).toHaveLength(1)
    expect(dropSpy).not.toHaveBeenCalled()

    const dropDef = defer<InkList>()
    dropSpy.mockReturnValue(dropDef.promise)
    post1.resolve({
      id: 'ink-real-1',
      scope: INK_SCOPE.BOARD,
      scopeId: 'b1',
      tool: INK_TOOL.PEN,
      color: '#E05A3F',
      width: 3.2,
      points: [[10, 10, 0.5], [20, 20, 0.5]],
      createdAt: 1,
    })
    post2.resolve({
      id: 'ink-real-2',
      scope: INK_SCOPE.BOARD,
      scopeId: 'b1',
      tool: INK_TOOL.PEN,
      color: '#E05A3F',
      width: 3.2,
      points: [[30, 30, 0.5], [40, 40, 0.5]],
      createdAt: 2,
    })
    dropDef.resolve({ strokes: [] })
    await Promise.all([s1, s2])

    // First stroke stays erased and dropInk was sent for ink-real-1; second stroke stays intact!
    expect(dropSpy).toHaveBeenCalledWith(INK_SCOPE.BOARD, 'b1', 'ink-real-1')
    expect(inkStore.get().buckets[key]?.map((item) => item.id)).toEqual(['ink-real-2'])
  })

  it('hits curved S-bend and loop-back relation edges accurately along their Bezier arc', () => {
    const left = makeNode('left', { x: 0, y: 0, w: 100, h: 60 })
    const right = makeNode('right', { x: 300, y: 200, w: 100, h: 60, sortOrder: 1 })
    const sLayout = layoutForest([left, right], null)
    const sRels = buildRelEdges(
      [{ id: 's-curve', boardId: 'b1', from: 'left', to: 'right', kind: EDGE_KIND.RELATION, label: '' }],
      sLayout.spots,
    )
    // At t=0.2, cubic Bezier passes through ~(149, 51), 20px away from diagonal start->mid (y=80)
    expect(hitRelEdge({ x: 149, y: 51 }, sRels)?.id).toBe('s-curve')
    expect(hitRelEdge({ x: 149, y: 110 }, sRels)).toBeNull()

    const top = makeNode('top', { x: 100, y: 100, w: 180, h: 60 })
    const bot = makeNode('bot', { x: 100, y: 260, w: 180, h: 60, sortOrder: 1 })
    const layout = layoutForest([top, bot], null)
    const rels = buildRelEdges(
      [{ id: 'loop-1', boardId: 'b1', from: 'bot', to: 'top', kind: EDGE_KIND.RELATION, label: '' }],
      layout.spots,
    )
    expect(hitRelEdge({ x: 312, y: 165 }, rels)?.id).toBe('loop-1')
  })
})
