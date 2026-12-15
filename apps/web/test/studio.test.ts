import { describe, expect, it } from 'vitest'
import { NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { BoardArt, MapNode } from '@easy-rss/shared'
import { ROOM, ROOT_ROUTE, SHEET_VIEW, formatRoute, parseRoute } from '@/domain/route'
import {
  DETENT,
  SPLIT_DEF,
  afterDropArt,
  clampSplit,
  findSentHit,
  indexNodeHits,
  nextDetent,
  pickActiveArt,
  snapDetent,
  stepSplit,
} from '@/domain/studio/split'
import { boardCloth, boardInk, boardWash, nextCloth } from '@/domain/theme'

function makeNode(overrides: Partial<MapNode> & Pick<MapNode, 'id'>): MapNode {
  return {
    boardId: 'b1',
    kind: NODE_KIND.EXCERPT,
    text: 'Sample excerpt',
    summary: '',
    color: '#C2410C',
    anchor: null,
    sourceId: 'a1',
    title: 'Art 1',
    x: 0,
    y: 0,
    w: null,
    h: null,
    shape: NODE_SHAPE.CARD,
    free: false,
    cardId: null,
    inbox: false,
    parentId: null,
    sortOrder: 0,
    collapsed: false,
    cardTitle: 'Concepts',
    note: '',
    tagColor: '',
    isFrame: false,
    extras: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

const SAMPLE_ARTS: readonly BoardArt[] = [
  { id: 'a1', title: 'One', feedTitle: 'Anthropic', color: '#C2410C', count: 3, addedAt: 1 },
  { id: 'a2', title: 'Two', feedTitle: 'OpenAI', color: '#0F766E', count: 1, addedAt: 2 },
  { id: 'a3', title: 'Three', feedTitle: 'Google', color: '#315DA2', count: 0, addedAt: 3 },
]

describe('atelier routes', () => {
  it('parses and formats shelf, studio, outline, and review deep links', () => {
    expect(parseRoute('/', '')).toEqual(ROOT_ROUTE)
    expect(formatRoute(ROOT_ROUTE)).toBe('/')

    const studio = parseRoute('/studio/b1', '?article=a2&view=outline&p=p1&s=p1-s2')
    expect(studio.room).toBe(ROOM.STUDIO)
    expect(studio.boardId).toBe('b1')
    expect(studio.articleId).toBe('a2')
    expect(studio.view).toBe(SHEET_VIEW.OUTLINE)
    expect(studio.sid).toBe('p1-s2')
    expect(formatRoute(studio)).toBe('/studio/b1?article=a2&view=outline&p=p1&s=p1-s2')

    const rev = parseRoute('/review', '?boardId=b1')
    expect(rev.room).toBe(ROOM.REVIEW)
    expect(rev.boardId).toBe('b1')
    expect(formatRoute(rev)).toBe('/review?boardId=b1')

    const legacy = parseRoute('/read/a9', '')
    expect(legacy.room).toBe(ROOM.STUDIO)
    expect(legacy.articleId).toBe('a9')
  })
})

describe('studio split, detents, tabs, and highlight index', () => {
  it('clamps split between 28% and 72% with 50% magnetic snap', () => {
    expect(clampSplit(12)).toBe(28)
    expect(clampSplit(88)).toBe(72)
    expect(clampSplit(49.1)).toBe(SPLIT_DEF)
    expect(clampSplit(51.2)).toBe(SPLIT_DEF)
    expect(clampSplit(62.5)).toBe(62.5)
    expect(stepSplit(50, -1)).toBe(48)
    expect(stepSplit(72, 1)).toBe(72)
  })

  it('cycles and snaps mobile bottom-sheet detents', () => {
    expect(nextDetent(DETENT.PEEK)).toBe(DETENT.HALF)
    expect(nextDetent(DETENT.HALF)).toBe(DETENT.FULL)
    expect(nextDetent(DETENT.FULL)).toBe(DETENT.PEEK)
    expect(snapDetent(170, 800)).toBe(DETENT.PEEK)
    expect(snapDetent(420, 800)).toBe(DETENT.HALF)
    expect(snapDetent(740, 800)).toBe(DETENT.FULL)
  })

  it('picks active article and resolves neighbor after tab removal', () => {
    expect(pickActiveArt('a3', SAMPLE_ARTS, 'f1')).toBe('a3')
    expect(pickActiveArt(null, SAMPLE_ARTS, 'f1')).toBe('a1')
    expect(pickActiveArt(null, [], 'f1')).toBe('f1')
    expect(afterDropArt(SAMPLE_ARTS, 'a1', 'a1')).toBe('a2')
    expect(afterDropArt(SAMPLE_ARTS, 'a3', 'a3')).toBe('a2')
    expect(afterDropArt(SAMPLE_ARTS, 'a1', 'a3')).toBe('a3')
  })

  it('indexes both main anchors and merged extras anchors by article', () => {
    const merged = makeNode({
      id: 'n1',
      tagColor: 'tag-1',
      anchor: { articleId: 'a1', pid: 'p1', sid: 'p1-s1' },
      extras: [
        {
          text: 'Merged cross-article quote',
          anchor: { articleId: 'a2', pid: 'p4', sid: 'p4-s0' },
          title: 'Two',
          color: '#0F766E',
        },
      ],
    })
    const hitsA1 = indexNodeHits([merged], 'a1', 'green')
    const hitsA2 = indexNodeHits([merged], 'a2', 'green')
    expect(findSentHit(hitsA1, [], 'b1', { pid: 'p1', sid: 'p1-s1' })).toEqual({
      nodeId: 'n1',
      color: 'tag-1',
    })
    expect(findSentHit(hitsA2, [], 'b1', { pid: 'p4', sid: 'p4-s0' })).toEqual({
      nodeId: 'n1',
      color: 'tag-1',
    })
  })

  it('maps cloth bindings and tag washes across color formats', () => {
    expect(boardCloth('green')).toEqual({ cloth: 'var(--cloth-0)', silk: 'var(--silk-0)' })
    expect(boardCloth('orange')).toEqual({ cloth: 'var(--cloth-1)', silk: 'var(--silk-1)' })
    expect(nextCloth(0)).toBe('green')
    expect(nextCloth(1)).toBe('orange')
    expect(boardInk('tag-2')).toBe('var(--tag-2)')
    expect(boardWash('#DCA135')).toContain('#DCA135')
  })
})
