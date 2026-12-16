import { describe, expect, it } from 'vitest'
import { NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { MapNode } from '@easy-rss/shared'
import { TAG_TONE, cardView, nodeOrigins, resolveTone, tagVar } from '@/domain/board'
import {
  TOPIC_PLACE,
  collectCardJobs,
  pruneClosedSel,
  topicSlot,
} from '@/domain/tree/batch'
import {
  bucketTree,
  buildCrumbs,
  countSubtree,
  dedupeOrder,
  flattenTree,
  hasCycle,
  openPathIds,
  pickRoots,
} from '@/domain/tree/forest'
import { colWidth, layoutForest, taperedInk } from '@/domain/tree/layout'
import {
  DROP_ZONE,
  TREE_ACT,
  applyLocalMove,
  dropMove,
  hitDropZone,
  siblingShift,
  stepMove,
} from '@/domain/tree/moves'
import {
  boxIntersects,
  buildRelWire,
  centerOnSpot,
  fitViewport,
  scaleLabel,
  screenToWorld,
  zoomAround,
} from '@/domain/tree/viewport'

function makeNode(
  id: string,
  parentId: string | null,
  sortOrder: number,
  extra: Partial<MapNode> = {},
): MapNode {
  return {
    id,
    boardId: 'b-1',
    kind: NODE_KIND.EXCERPT,
    text: `Sentence for ${id}`,
    summary: '',
    color: '#C2410C',
    anchor: { articleId: 'art-1', pid: 'p1', sid: `p1-${id}` },
    sourceId: 'art-1',
    title: 'The Shape of a Thought',
    x: 0,
    y: 0,
    w: null,
    h: null,
    shape: NODE_SHAPE.CARD,
    free: false,
    cardId: null,
    inbox: false,
    parentId,
    sortOrder,
    collapsed: false,
    cardTitle: `Card ${id}`,
    note: '',
    tagColor: 'yellow',
    isFrame: false,
    extras: [],
    createdAt: sortOrder + 1,
    updatedAt: sortOrder + 1,
    ...extra,
  }
}

describe('forest bucketing, pre-order flattening, and cycle safety', () => {
  it('sorts siblings stably by sortOrder then createdAt and hides collapsed subtrees', () => {
    const nodes: readonly MapNode[] = [
      makeNode('root', null, 0),
      makeNode('b', 'root', 1, { createdAt: 10 }),
      makeNode('a', 'root', 0, { collapsed: true }),
      makeNode('a1', 'a', 0),
      makeNode('a2', 'a', 1),
      makeNode('a1-sub', 'a1', 0),
    ]
    const buckets = bucketTree(nodes)
    expect(buckets.get('root')?.map((n) => n.id)).toEqual(['a', 'b'])
    expect(countSubtree(buckets, 'a')).toBe(3)

    const flat = flattenTree(nodes, null)
    expect(flat.map((r) => [r.node.id, r.depth, r.hidden])).toEqual([
      ['root', 0, 5],
      ['a', 1, 3],
      ['b', 1, 0],
    ])
    expect(openPathIds(nodes, 'a1-sub')).toEqual(['a'])

    const focused = flattenTree(nodes, 'b')
    expect(focused.map((r) => r.node.id)).toEqual(['b'])

    const crumbs = buildCrumbs('Machine Minds', nodes, 'a1', (n) => cardView(n).title)
    expect(crumbs).toEqual([
      { id: null, label: 'Machine Minds' },
      { id: 'root', label: 'Card root' },
      { id: 'a', label: 'Card a' },
      { id: 'a1', label: 'Card a1' },
    ])
  })

  it('guards against corrupted parentId cycles without infinite recursion', () => {
    const cyclic: readonly MapNode[] = [
      makeNode('c1', 'c2', 0),
      makeNode('c2', 'c1', 0),
      makeNode('ok', null, 1),
    ]
    expect(hasCycle(cyclic, 'c1', 'c2')).toBe(true)
    const rows = flattenTree(cyclic, null)
    expect(rows.map((r) => r.node.id)).toEqual(['ok'])
  })
})

describe('three-zone drop detection and outline keyboard tree restructuring', () => {
  it('splits row band at 25% and 75% into before / inside / after', () => {
    const band = { top: 100, height: 80 }
    expect(hitDropZone(110, band)).toBe(DROP_ZONE.BEFORE)
    expect(hitDropZone(140, band)).toBe(DROP_ZONE.INSIDE)
    expect(hitDropZone(175, band)).toBe(DROP_ZONE.AFTER)
  })

  it('computes cycle-safe slots for drag zones, Tab indent, Shift+Tab outdent, and Alt arrows', () => {
    const nodes: readonly MapNode[] = [
      makeNode('p', null, 0),
      makeNode('c1', 'p', 0),
      makeNode('c2', 'p', 1),
      makeNode('c3', 'p', 2),
      makeNode('leaf', 'c2', 0),
    ]

    // Reject dropping ancestor into own descendant
    expect(dropMove(nodes, 'c2', 'leaf', DROP_ZONE.INSIDE)).toBeNull()
    expect(dropMove(nodes, 'p', 'c2', DROP_ZONE.BEFORE)).toBeNull()

    // Same-parent reorder removes dragged item before computing target index
    expect(dropMove(nodes, 'c1', 'c2', DROP_ZONE.AFTER)).toEqual({ parentId: 'p', index: 1 })
    expect(dropMove(nodes, 'c3', 'c1', DROP_ZONE.BEFORE)).toEqual({ parentId: 'p', index: 0 })
    expect(dropMove(nodes, 'c3', 'c1', DROP_ZONE.INSIDE)).toEqual({ parentId: 'c1' })

    // Tab indent hangs c2 under previous sibling c1; first child c1 cannot indent
    expect(stepMove(nodes, 'c1', TREE_ACT.INDENT)).toBeNull()
    expect(stepMove(nodes, 'c2', TREE_ACT.INDENT)).toEqual({ parentId: 'c1' })

    // Shift+Tab outdent places leaf right after its parent c2 under p; root p cannot outdent
    expect(stepMove(nodes, 'p', TREE_ACT.OUTDENT)).toBeNull()
    expect(stepMove(nodes, 'leaf', TREE_ACT.OUTDENT)).toEqual({ parentId: 'p', index: 2 })

    // Alt+Up / Alt+Down sibling swap
    expect(stepMove(nodes, 'c2', TREE_ACT.UP)).toEqual({ parentId: 'p', index: 0 })
    expect(stepMove(nodes, 'c2', TREE_ACT.DOWN)).toEqual({ parentId: 'p', index: 2 })
    expect(stepMove(nodes, 'c3', TREE_ACT.DOWN)).toBeNull()

    // Sibling parting shifts ±5px
    const shifts = siblingShift(nodes, 'leaf', 'c2', DROP_ZONE.BEFORE)
    expect(shifts.get('c1')).toBe(-5)
    expect(shifts.get('c2')).toBe(5)

    // Optimistic local move reindexes siblings and unfolds target parent
    const closedParent = nodes.map((n) => (n.id === 'c1' ? { ...n, collapsed: true } : n))
    const moved = applyLocalMove(closedParent, 'c3', { parentId: 'c1' })
    expect(moved.find((n) => n.id === 'c1')?.collapsed).toBe(false)
    expect(moved.find((n) => n.id === 'c3')?.parentId).toBe('c1')
  })
})

describe('multi-select ordering, composite origins, and mindmap framework geometry', () => {
  it('preserves user selection order, prunes hidden descendants, and dedupes card jobs', () => {
    const mergedNode = makeNode('m1', null, 0, {
      extras: [
        {
          text: 'Cross-article quote',
          anchor: { articleId: 'art-2', pid: 'p4', sid: 'p4-s2' },
          title: 'Quanta',
          color: '#875982',
        },
        {
          text: 'Duplicate sentence',
          anchor: { articleId: 'art-1', pid: 'p1', sid: 'p1-m1' },
          title: 'The Shape of a Thought',
          color: '#C2410C',
        },
      ],
    })
    const child = makeNode('m2', 'm1', 0)
    const nodes = [mergedNode, child]

    expect(dedupeOrder(['m2', 'm1', 'm2'])).toEqual(['m2', 'm1'])
    expect(pickRoots(nodes, ['m2', 'm1'])).toEqual(['m1'])

    const pruned = pruneClosedSel(nodes, 'm1', ['m1', 'm2'], 'm2')
    expect(pruned.selectedIds).toEqual(['m1'])
    expect(pruned.mountId).toBe('m1')

    const jobs = collectCardJobs(nodes, ['m1'])
    expect(jobs).toHaveLength(2)
    expect(nodeOrigins(mergedNode)).toHaveLength(3)
    expect(resolveTone('1')).toBe(TAG_TONE.GREEN)
    expect(tagVar('blue')).toBe('var(--tag-2)')
    expect(
      topicSlot(nodes, null, {
        place: TOPIC_PLACE.SIBLING,
        refId: 'm1',
        title: 'Next',
        note: '',
        tagColor: 'yellow',
      }),
    ).toEqual({ parentId: null, index: 1 })
  })

  it('computes 158 / 186 / 210 column widths, dashed framework bounds, and viewport math', () => {
    expect(colWidth(0, false)).toBe(158)
    expect(colWidth(1, false)).toBe(186)
    expect(colWidth(2, false)).toBe(210)
    expect(colWidth(4, false)).toBe(210)
    expect(colWidth(1, true)).toBe(188)

    const nodes: readonly MapNode[] = [
      makeNode('r', null, 0),
      makeNode('f', 'r', 0, { kind: NODE_KIND.TOPIC, isFrame: true, cardTitle: 'Representation' }),
      makeNode('k1', 'f', 0),
      makeNode('k2', 'f', 1),
    ]
    const layout = layoutForest(nodes, null, { k1: 96, k2: 96 })
    expect(layout.frames).toHaveLength(1)
    const frame = layout.frames[0]!
    const head = layout.spots.get('f')!
    const kid1 = layout.spots.get('k1')!
    expect(head.frameHead).toBe(true)
    expect(head.w).toBe(188)
    expect(kid1.x).toBe(frame.x + 18)
    expect(frame.w).toBeGreaterThan(kid1.w + 20)

    const stroke = taperedInk({ x: 0, y: 50 }, { x: 200, y: 120 })
    expect(stroke.ink.startsWith('M')).toBe(true)
    expect(stroke.ink.endsWith('Z')).toBe(true)

    const vp = fitViewport({ w: 800, h: 600 }, layout.bounds)
    expect(vp.scale).toBeGreaterThanOrEqual(0.43)
    expect(vp.scale).toBeLessThanOrEqual(1.13)
    expect(scaleLabel(1)).toBe('100%')

    const zoomed = zoomAround(vp, 10, { x: 400, y: 300 })
    expect(zoomed.scale).toBe(2.4)
    const centered = centerOnSpot(vp, kid1, { w: 800, h: 600 })
    expect(centered.scale).toBeGreaterThanOrEqual(1)

    const worldPt = screenToWorld(
      { x: centered.x + kid1.x * centered.scale + 10, y: centered.y + kid1.y * centered.scale + 10 },
      { x: 0, y: 0, w: 800, h: 600 },
      centered,
    )
    const wire = buildRelWire('r', worldPt, layout.spots)
    expect(wire?.toId).toBe('k1')
    expect(boxIntersects({ x: 0, y: 0, w: 50, h: 50 }, { x: 40, y: 40, w: 20, h: 20 })).toBe(true)
  })
})
