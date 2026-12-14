import { describe, expect, it } from 'vitest'
import { SRS_GRADE, THEME_MODE, VIEW_MODE, WORD_STATE } from '@easy-rss/shared'
import { buildEdges, countInbox, nodeBoxes, nodeSpots } from '@/domain/board'
import { dockSpots } from '@/domain/board-dock'
import { readMins, relTime } from '@/domain/format'
import { evalDrag, markTargets } from '@/domain/review'
import { formatRoute, parseRoute } from '@/domain/route'
import { THEME_KEY, boardInk, boardWash, resolveTheme } from '@/domain/theme'
import { estLines, findExcerpt, indexMarks, splitWords, wordClass } from '@/domain/words'

describe('route domain', () => {
  it('parses and formats deep links across read, review, and map', () => {
    const read = parseRoute('/read/art-1', '?p=p2&s=p2-s1')
    expect(read.mode).toBe(VIEW_MODE.READ)
    expect(read.articleId).toBe('art-1')
    expect(read.pid).toBe('p2')
    expect(read.sid).toBe('p2-s1')
    expect(formatRoute(read)).toBe('/read/art-1?p=p2&s=p2-s1')

    const map = parseRoute('/map/b-9', '?n=n-3')
    expect(map.mode).toBe(VIEW_MODE.BOARD)
    expect(map.boardId).toBe('b-9')
    expect(map.nodeId).toBe('n-3')
    expect(formatRoute(map)).toBe('/map/b-9?n=n-3')
  })
})

describe('theme and format domain', () => {
  it('resolves V1 paper default and V3 light / sepia / dark themes', () => {
    expect(resolveTheme(THEME_MODE.AUTO, false)).toBe(THEME_KEY.PAPER)
    expect(resolveTheme(THEME_MODE.AUTO, true)).toBe(THEME_KEY.DARK)
    expect(resolveTheme(THEME_MODE.LIGHT, false)).toBe(THEME_KEY.LIGHT)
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

  it('counts inbox nodes and builds cross-source gradient edges', () => {
    const nodes = [
      {
        id: 'n1',
        boardId: 'b1',
        kind: 'excerpt' as const,
        text: 'First excerpt',
        summary: '',
        color: '#C2410C',
        anchor: null,
        sourceId: 'f1',
        title: 'Anthropic',
        x: 100,
        y: 120,
        cardId: null,
        inbox: false,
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
        anchor: null,
        sourceId: 'f2',
        title: 'OpenAI',
        x: 420,
        y: 220,
        cardId: null,
        inbox: false,
        createdAt: 2,
        updatedAt: 2,
      },
    ]
    expect(countInbox(nodes)).toBe(0)
    const spots = nodeSpots(nodes, null, null)
    const boxes = nodeBoxes(nodes, spots, {}, false)
    const edges = buildEdges(
      nodes,
      [{ id: 'e1', boardId: 'b1', from: 'n1', to: 'n2', kind: 'relation' }],
      boxes,
    )
    expect(edges).toHaveLength(1)
    expect(edges[0]?.gradId).toBeTruthy()

    const docked = dockSpots({ nodes, sizes: {}, moveId: null, moveAt: null })
    expect(docked.get('n1')?.x).toBe(28)
    expect(docked.get('n2')?.x).toBe(28)
    expect((docked.get('n2')?.y ?? 0) > (docked.get('n1')?.y ?? 0)).toBe(true)
  })
})
