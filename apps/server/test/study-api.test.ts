import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  artDetailSchema,
  artListSchema,
  boardListSchema,
  boardViewSchema,
  cardListSchema,
  cardPeekSchema,
  cardSavedSchema,
  mapNodeSchema,
  nodeSavedSchema,
  reviewOutSchema,
} from '@easy-rss/shared'
import { createApp } from '@/app'
import { closeDb } from '@/infra/db'
import { ITEM_A, ITEM_C, SIDEBAR_HTML, routeFetch, rssXml } from './feeds/fixtures'

const JSON_HEAD = { 'Content-Type': 'application/json' }
const RICH_A = {
  ...ITEM_A,
  body: '<p>Intro words come first.</p><p>Large models learn quickly. They generalize well.</p><p>Closing words end it.</p>',
}
const RICH_C = { ...ITEM_C, body: '<p>Claude reads the constitution carefully. Alignment matters.</p>' }

async function _call(path: string, method = 'GET', body?: object): Promise<Response> {
  const init: RequestInit = { method, headers: JSON_HEAD }
  if (body) {
    init.body = JSON.stringify(body)
  }
  return createApp().request(path, init)
}

async function _json(path: string, method = 'GET', body?: object): Promise<unknown> {
  const res = await _call(path, method, body)
  expect(res.status).toBe(200)
  return res.json()
}

async function _firstSid(articleId: string): Promise<{ pid: string; sid: string }> {
  const detail = artDetailSchema.parse(await _json(`/api/articles/${articleId}`))
  const para = detail.paras.find((item) => item.sents.length > 1) ?? detail.paras[0]
  return { pid: para?.pid ?? '', sid: para?.sents[0]?.sid ?? '' }
}

describe('study set, hierarchy and review deck API', () => {
  beforeEach(async () => {
    process.env.DB_PATH = ':memory:'
    process.env.FRESHRSS_URL = 'https://rss.example.com'
    process.env.FRESHRSS_USER = 'carl'
    process.env.FRESHRSS_PASS = 'secret'
    vi.stubGlobal(
      'fetch',
      vi.fn(
        routeFetch({
          'get=f_7': rssXml([RICH_A]),
          'get=f_9': rssXml([RICH_C]),
          'state=2': rssXml([RICH_A, RICH_C]),
          'get=s': rssXml([]),
          '/i/': SIDEBAR_HTML,
        }),
      ),
    )
    await _json('/api/feeds/sync', 'POST')
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
    delete process.env.FRESHRSS_USER
    delete process.env.FRESHRSS_PASS
  })

  it('binds articles to the study set, builds the tree and shows shelf previews', async () => {
    const added = boardViewSchema.parse(await _json('/api/boards/current/articles', 'POST', { articleId: ITEM_C.id }))
    expect(added.articles[0]).toMatchObject({ id: ITEM_C.id, title: 'Constitutional AI', feedTitle: 'Anthropic', count: 0 })
    expect(added.articles[0]?.color).not.toBe('')
    expect((await _call('/api/boards/current/articles', 'POST', { articleId: 'ghost' })).status).toBe(404)
    const anchor = { articleId: ITEM_A.id, ...(await _firstSid(ITEM_A.id)) }
    const root = nodeSavedSchema.parse(await _json('/api/boards/current/nodes', 'POST', { text: 'Scaling', cardTitle: 'Key' }))
    const leaf = nodeSavedSchema.parse(await _json('/api/boards/current/nodes', 'POST', { anchor }))
    expect(leaf.board.artCount).toBe(2)
    const boardId = leaf.board.id
    const moved = boardViewSchema.parse(
      await _json(`/api/boards/${boardId}/nodes/${leaf.node.id}/move`, 'POST', { parentId: root.node.id, index: 0 }),
    )
    expect(moved.nodes.find((node) => node.id === leaf.node.id)?.parentId).toBe(root.node.id)
    expect((await _call(`/api/boards/${boardId}/nodes/${root.node.id}/move`, 'POST', { parentId: leaf.node.id })).status).toBe(400)
    const patched = mapNodeSchema.parse(
      await _json(`/api/boards/${boardId}/nodes/${root.node.id}`, 'PATCH', { note: 'mine', collapsed: true, isFrame: true }),
    )
    expect(patched).toMatchObject({ note: 'mine', collapsed: true, isFrame: true, cardTitle: 'Key' })
    const shelf = boardListSchema.parse(await _json('/api/boards'))
    expect(shelf.boards[0]?.previewArts?.map((art) => art.title)).toEqual(['Constitutional AI', 'Scaling laws & alignment'])
    const dropped = boardViewSchema.parse(await _json(`/api/boards/${boardId}/articles/${ITEM_C.id}`, 'DELETE'))
    expect(dropped.articles.map((art) => art.id)).toEqual([ITEM_A.id])
  })

  it('groups, merges and auto-groups through the board endpoints', async () => {
    const anchorA = { articleId: ITEM_A.id, ...(await _firstSid(ITEM_A.id)) }
    const anchorC = { articleId: ITEM_C.id, ...(await _firstSid(ITEM_C.id)) }
    const one = nodeSavedSchema.parse(await _json('/api/boards/current/nodes', 'POST', { anchor: anchorA }))
    const two = nodeSavedSchema.parse(await _json('/api/boards/current/nodes', 'POST', { anchor: anchorC }))
    const boardId = one.board.id
    const auto = boardViewSchema.parse(await _json(`/api/boards/${boardId}/auto-group`, 'POST', { mode: 'article' }))
    expect(auto.nodes.filter((node) => node.isFrame).map((node) => node.cardTitle)).toEqual([
      'Scaling laws & alignment',
      'Constitutional AI',
    ])
    expect((await _call(`/api/boards/${boardId}/auto-group`, 'POST', { mode: 'feed' })).status).toBe(400)
    const grouped = boardViewSchema.parse(
      await _json(`/api/boards/${boardId}/group`, 'POST', { nodeIds: [one.node.id, two.node.id], title: 'Both' }),
    )
    expect(grouped.nodes.find((node) => node.cardTitle === 'Both')?.isFrame).toBe(true)
    expect((await _call(`/api/boards/${boardId}/group`, 'POST', { nodeIds: [one.node.id] })).status).toBe(400)
    const merged = boardViewSchema.parse(
      await _json(`/api/boards/${boardId}/merge`, 'POST', { nodeIds: [one.node.id, two.node.id] }),
    )
    const card = merged.nodes.find((node) => node.id === one.node.id)
    expect(card?.extras.map((item) => item.anchor?.articleId)).toEqual([ITEM_C.id])
    expect(merged.articles.map((art) => [art.id, art.count])).toEqual([
      [ITEM_A.id, 1],
      [ITEM_C.id, 1],
    ])
  })

  it('filters the review deck by study set or feed, peeks context and undoes a grade', async () => {
    const sidA = (await _firstSid(ITEM_A.id)).sid
    const sidC = (await _firstSid(ITEM_C.id)).sid
    const cardA = cardSavedSchema.parse(await _json('/api/cards', 'POST', { articleId: ITEM_A.id, sid: sidA })).card
    const cardC = cardSavedSchema.parse(await _json('/api/cards', 'POST', { articleId: ITEM_C.id, sid: sidC })).card
    const feedA = artListSchema.parse(await _json('/api/articles')).articles.find((art) => art.id === ITEM_A.id)?.feedId
    const byFeed = cardListSchema.parse(await _json(`/api/cards?due=1&feedId=${feedA ?? ''}`))
    expect(byFeed.cards.map((card) => card.id)).toEqual([cardA.id])
    expect(byFeed.total).toBe(1)
    expect(cardListSchema.parse(await _json('/api/cards?boardId=current')).cards).toHaveLength(0)
    await _json('/api/boards/current/articles', 'POST', { articleId: ITEM_C.id })
    const byBoard = cardListSchema.parse(await _json('/api/cards?due=1&boardId=current'))
    expect(byBoard.cards.map((card) => card.id)).toEqual([cardC.id])
    expect(cardListSchema.parse(await _json('/api/cards')).cards).toHaveLength(2)
    const peek = cardPeekSchema.parse(await _json(`/api/cards/${cardA.id}/context`))
    expect(peek).toMatchObject({
      before: 'Intro words come first.',
      sentence: cardA.text,
      after: 'Closing words end it.',
      feedTitle: 'OpenAI News',
    })
    const graded = reviewOutSchema.parse(await _json(`/api/cards/${cardA.id}/review`, 'POST', { grade: 'good' }))
    expect(graded.card.srs.reps).toBe(1)
    const undone = reviewOutSchema.parse(await _json(`/api/cards/${cardA.id}/undo`, 'POST'))
    expect(undone.card.srs).toEqual(cardA.srs)
    expect(undone.stats.doneToday).toBe(0)
    expect((await _call(`/api/cards/${cardA.id}/undo`, 'POST')).status).toBe(400)
  })
})
