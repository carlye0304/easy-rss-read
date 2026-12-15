import { describe, expect, it } from 'vitest'
import { SRS_GRADE, THEME_MODE, WORD_STATE } from '@easy-rss/shared'
import { boardLabel, cardView, nodeOrigins } from '@/domain/board'
import { layoutForest } from '@/domain/tree/layout'
import { buildRelEdges } from '@/domain/tree/viewport'
import { readMins, relTime } from '@/domain/format'
import { evalDrag, markTargets } from '@/domain/review'
import { ROOM, formatRoute, parseRoute } from '@/domain/route'
import { THEME_KEY, boardInk, boardWash, isDarkTheme, resolveTheme } from '@/domain/theme'
import { estLines, findExcerpt, indexMarks, splitWords, wordClass } from '@/domain/words'

describe('route domain', () => {
  it('parses legacy /read and /map deep links into V5 studio routes', () => {
    const read = parseRoute('/read/art-1', '?p=p2&s=p2-s1')
    expect(read.room).toBe(ROOM.STUDIO)
    expect(read.articleId).toBe('art-1')
    expect(read.pid).toBe('p2')
    expect(read.sid).toBe('p2-s1')
    expect(formatRoute(read)).toBe('/studio?article=art-1&p=p2&s=p2-s1')

    const map = parseRoute('/map/b-9', '?n=n-3')
    expect(map.room).toBe(ROOM.STUDIO)
    expect(map.boardId).toBe('b-9')
    expect(map.nodeId).toBe('n-3')
    expect(formatRoute(map)).toBe('/studio/b-9?n=n-3')
    expect(parseRoute('/settings', '').room).toBe(ROOM.SETTINGS)
    expect(formatRoute(parseRoute('/settings', ''))).toBe('/settings')
  })

  it('pre-chunks common English phrases and collocations while preserving single-word mode', () => {
    const pieces = splitWords('Coding agents take advantage of context window in order to scale up.')
    expect(pieces.filter((p) => p.phrase).map((p) => p.lower)).toEqual([
      'coding agents',
      'take advantage of',
      'context window',
      'in order to',
      'scale up',
    ])
    expect(splitWords('take advantage of', false).filter((p) => p.phrase)).toHaveLength(0)
  })
})

describe('theme and format domain', () => {
  it('resolves V1 paper default and V3 light / sepia / dark themes', () => {
    expect(resolveTheme(THEME_MODE.AUTO, false)).toBe(THEME_KEY.PAPER)
    expect(resolveTheme(THEME_MODE.AUTO, true)).toBe(THEME_KEY.DARK)
    expect(resolveTheme(THEME_MODE.LIGHT, false)).toBe(THEME_KEY.LIGHT)
    expect(resolveTheme(THEME_MODE.SLATE, false)).toBe(THEME_KEY.SLATE)
    expect(resolveTheme(THEME_MODE.MIDNIGHT, false)).toBe(THEME_KEY.MIDNIGHT)
    expect(resolveTheme(THEME_MODE.OBSIDIAN, false)).toBe(THEME_KEY.OBSIDIAN)
    expect(resolveTheme(THEME_MODE.FOREST, false)).toBe(THEME_KEY.FOREST)
    expect(isDarkTheme(THEME_KEY.PAPER)).toBe(false)
    expect(isDarkTheme(THEME_KEY.SLATE)).toBe(true)
    expect(isDarkTheme(THEME_KEY.OBSIDIAN)).toBe(true)
    expect(boardWash('green')).toBe('var(--hl-green)')
    expect(boardInk('unknown')).toBe('var(--hl-ink-yellow)')
  })

  it('formats pure numeric relative times without copy noise', () => {
    const now = 1_700_000_000_000
    expect(relTime(now - 120_000, now)).toBe('2m')
    expect(relTime(now - 7_200_000, now)).toBe('2h')
    expect(readMins(14)).toBe('14m')
  })
})

describe('word splitting and study marks', () => {
  it('splits English prose into clickable words while preserving punctuation', () => {
    const parts = splitWords('Reward models fine-tune GPT-5, truthfully.')
    const words = parts.filter((item) => item.lower !== null).map((item) => item.lower)
    expect(words).toEqual(['reward', 'models', 'fine-tune', 'gpt-5', 'truthfully'])
    expect(parts.map((item) => item.text).join('')).toBe('Reward models fine-tune GPT-5, truthfully.')
  })

  it('indexes word marks and hides mastered words', () => {
    const marks = indexMarks([
      { word: 'aligned', lemma: 'align', state: WORD_STATE.LEARNING, cardId: 'c1', stability: 4 },
      { word: 'model', lemma: 'model', state: WORD_STATE.MASTERED, cardId: 'c2', stability: 30 },
    ])
    expect(wordClass(marks.get('aligned')?.state)).toBe(WORD_STATE.LEARNING)
    expect(wordClass(marks.get('align')?.state)).toBe(WORD_STATE.LEARNING)
    expect(wordClass(marks.get('model')?.state)).toBe('')
    expect(estLines('Short sentence.')).toBe(1)
  })

  it('isolates excerpt identity per active board', () => {
    const excerpts = [
      { pid: 'p1', sid: 'p1-s0', nodeId: 'n1', boardId: 'board-a', color: 'yellow' },
    ]
    expect(findExcerpt(excerpts, 'p1', 'p1-s0', 'board-a')?.nodeId).toBe('n1')
    expect(findExcerpt(excerpts, 'p1', 'p1-s0', 'board-b')).toBeUndefined()
  })
})

describe('review and board pure logic', () => {
  it('highlights target words and restricts swipe grading to horizontal Good/Again', () => {
    const parts = markTargets('A reward model is only a proxy.', [
      { word: 'proxy', lemma: 'proxy', ipa: '', pos: 'n.', meaning: '代理' },
    ])
    expect(parts.some((part) => part.hit && part.text === 'proxy')).toBe(true)
    expect(evalDrag(96, 0).grade).toBe(SRS_GRADE.GOOD)
    expect(evalDrag(-96, 0).grade).toBe(SRS_GRADE.AGAIN)
    expect(evalDrag(0, -120).commit).toBe(false)
  })

  it('lays out tree nodes and builds cross-source gradient relation edges', () => {
    const nodes = [
      {
        id: 'n1',
        boardId: 'b1',
        kind: 'excerpt' as const,
        text: 'First excerpt',
        summary: '',
        color: '#C2410C',
        anchor: { articleId: 'a1', pid: 'p1', sid: 'p1-s0' },
        sourceId: 'f1',
        title: 'Anthropic',
        x: 100,
        y: 120,
        w: null,
        h: null,
        shape: 'card' as const,
        free: false,
        cardId: null,
        inbox: false,
        parentId: null,
        sortOrder: 0,
        collapsed: false,
        cardTitle: 'Concepts',
        note: '',
        tagColor: 'yellow',
        isFrame: false,
        extras: [
          {
            text: 'Merged extra',
            anchor: { articleId: 'a2', pid: 'p3', sid: 'p3-s1' },
            title: 'Quanta',
            color: '#875982',
          },
        ],
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'n2',
        boardId: 'b1',
        kind: 'excerpt' as const,
        text: 'Second excerpt',
        summary: '',
        color: '#0F766E',
        anchor: { articleId: 'a2', pid: 'p2', sid: 'p2-s0' },
        sourceId: 'f2',
        title: 'OpenAI',
        x: 420,
        y: 220,
        w: null,
        h: null,
        shape: 'card' as const,
        free: false,
        cardId: null,
        inbox: false,
        parentId: 'n1',
        sortOrder: 0,
        collapsed: false,
        cardTitle: 'Features',
        note: 'Look for a direction',
        tagColor: 'green',
        isFrame: false,
        extras: [],
        createdAt: 2,
        updatedAt: 2,
      },
    ]
    expect(
      boardLabel(
        {
          id: 'b1',
          name: '',
          color: 'green',
          nodeCount: 2,
          artCount: 2,
          createdAt: 1,
          updatedAt: 1,
        },
        [],
      ),
    ).toBe('1')
    expect(cardView(nodes[0]!).title).toBe('Concepts')
    expect(nodeOrigins(nodes[0]!)).toHaveLength(2)

    const layout = layoutForest(nodes, null)
    const rels = buildRelEdges(
      [{ id: 'e1', boardId: 'b1', from: 'n1', to: 'n2', kind: 'relation', label: '' }],
      layout.spots,
    )
    expect(rels).toHaveLength(1)
    expect(rels[0]?.stroke).toBeTruthy()
    expect(rels[0]?.d).toContain('M ')
    expect((layout.spots.get('n2')?.x ?? 0) > (layout.spots.get('n1')?.x ?? 0)).toBe(true)
  })
})
