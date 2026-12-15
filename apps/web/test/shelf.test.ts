import { describe, expect, it } from 'vitest'
import { READ_SCOPE } from '@easy-rss/shared'
import type { Board } from '@easy-rss/shared'
import {
  artPct,
  boardSyncKey,
  boardsForArt,
  coverDate,
  coverSlips,
  feedInitial,
  firstBoardId,
  hasArtBoard,
  indexArtBoards,
  plateSlot,
  scopeSlot,
  syncViewArts,
} from '@/domain/shelf'

function _makeBoard(id: string, name: string, color: string, artCount = 0): Board {
  return {
    id,
    name,
    color,
    nodeCount: 0,
    artCount,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_702_600_000_000,
  }
}

describe('shelf domain', () => {
  it('computes cover foil slots, dates, fan slips, feed initials, and reading progress', () => {
    expect([0, 1, 2, 3, 4, 5].map(plateSlot)).toEqual([0, 1, 2, 3, 0, 1])
    expect(coverDate(0)).toBe('')
    expect(coverDate(new Date(2026, 11, 9, 10, 0).getTime())).toBe('12/09')

    const slips = coverSlips([
      { id: 'a1', title: 'First', color: '#c2410c' },
      { id: 'a2', title: 'Second', color: '#0f766e' },
      { id: 'a3', title: 'Third', color: '#315da2' },
      { id: 'a4', title: 'Fourth', color: '#875982' },
    ])
    expect(slips.map((item) => item.id)).toEqual(['a3', 'a2', 'a1'])
    expect(coverSlips([])).toEqual([])

    expect(feedInitial('  [Quanta Magazine]')).toBe('Q')
    expect(feedInitial('---')).toBe('R')
    expect(artPct(true, 0.2)).toBe(100)
    expect(artPct(false, 0.62)).toBe(62)
    expect(scopeSlot(READ_SCOPE.UNREAD)).toBe(0)
    expect(scopeSlot(READ_SCOPE.ALL)).toBe(1)
    expect(scopeSlot(READ_SCOPE.STARRED)).toBe(2)
  })

  it('indexes article-to-board membership in shelf order and updates on collect/drop', () => {
    const b1 = _makeBoard('b1', 'Machine Minds', 'green', 2)
    const b2 = _makeBoard('b2', 'Time & Memory', 'orange', 1)
    const boards = [b1, b2]
    expect(boardSyncKey(boards)).toBe('b1:2|b2:1')

    const map = indexArtBoards(
      [
        {
          board: b2,
          articles: [{ id: 'art-1', title: 'A1', feedTitle: 'F1', color: '#111', count: 1, addedAt: 2 }],
        },
        {
          board: b1,
          articles: [
            { id: 'art-1', title: 'A1', feedTitle: 'F1', color: '#111', count: 2, addedAt: 1 },
            { id: 'art-2', title: 'A2', feedTitle: 'F2', color: '#222', count: 0, addedAt: 3 },
          ],
        },
      ],
      boards,
    )

    expect(map['art-1']).toEqual(['b1', 'b2'])
    expect(firstBoardId(map, 'art-1', boards)).toBe('b1')
    expect(firstBoardId(map, 'art-9', boards)).toBeNull()
    expect(hasArtBoard(map, 'b2', 'art-1')).toBe(true)
    expect(hasArtBoard(map, 'b2', 'art-2')).toBe(false)
    expect(boardsForArt(map, 'art-1', boards).map((item) => item.id)).toEqual(['b1', 'b2'])

    const afterAdd = syncViewArts(
      map,
      {
        board: b2,
        articles: [
          { id: 'art-1', title: 'A1', feedTitle: 'F1', color: '#111', count: 1, addedAt: 2 },
          { id: 'art-2', title: 'A2', feedTitle: 'F2', color: '#222', count: 0, addedAt: 4 },
        ],
      },
      boards,
    )
    expect(afterAdd['art-2']).toEqual(['b1', 'b2'])

    const afterDrop = syncViewArts(afterAdd, { board: b1, articles: [] }, boards)
    expect(afterDrop['art-1']).toEqual(['b2'])
    expect(afterDrop['art-2']).toEqual(['b2'])
  })
})
