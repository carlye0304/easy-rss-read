import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  artDetailSchema,
  boardListSchema,
  boardViewSchema,
  cardDropSchema,
  cardListSchema,
  cardSavedSchema,
  lookupResSchema,
  nodeCardSchema,
  nodeSavedSchema,
  reviewOutSchema,
  rssConfigSchema,
  transOutSchema,
} from '@easy-rss/shared'
import { createApp } from '@/app'
import { closeDb } from '@/infra/db'
import { ITEM_A, ITEM_C, SIDEBAR_HTML, routeFetch, rssXml } from './feeds/fixtures'

const JSON_HEAD = { 'Content-Type': 'application/json' }
const LONG_A = {
  ...ITEM_A,
  body: '<div class="share-bar">Share this</div><p>Large models learn quickly. They generalize well to new tasks.</p><pre><code>x = 1</code></pre>',
}
const LONG_C = { ...ITEM_C, body: '<p>Claude reads the constitution carefully. Alignment matters.</p>' }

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

describe('HTTP API end to end', () => {
  beforeEach(async () => {
    process.env.DB_PATH = ':memory:'
    process.env.FRESHRSS_URL = 'https://rss.example.com'
    process.env.FRESHRSS_USER = 'carl'
    process.env.FRESHRSS_PASS = 'secret'
    vi.stubGlobal('fetch', vi.fn(routeFetch({
      'get=f_7': rssXml([LONG_A]),
      'get=f_9': rssXml([LONG_C]),
      'state=2': rssXml([LONG_A, LONG_C]),
      'get=s': rssXml([]),
      '/i/': SIDEBAR_HTML,
    })))
    await _json('/api/feeds/sync', 'POST')
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
    delete process.env.FRESHRSS_USER
    delete process.env.FRESHRSS_PASS
  })

  it('returns article detail with stable pid/sid and masked config', async () => {
    const detail = artDetailSchema.parse(await _json(`/api/articles/${ITEM_A.id}`))
    const text = detail.paras.find((para) => para.sents.length > 1)
    expect(text?.sents.map((sent) => sent.sid)).toEqual([`${text?.pid ?? ''}-s0`, `${text?.pid ?? ''}-s1`])
    expect(detail.paras.some((para) => para.text.includes('Share this'))).toBe(false)
    expect(detail.raw.some((para) => para.pid === text?.pid)).toBe(true)
    const config = rssConfigSchema.parse(await _json('/api/feeds/config'))
    expect(config.hasPass).toBe(true)
    expect(JSON.stringify(config)).not.toContain('secret')
  })

  it('translates, looks up words, makes merged cards and reviews them', async () => {
    const detail = artDetailSchema.parse(await _json(`/api/articles/${ITEM_A.id}`))
    const para = detail.paras.find((item) => item.sents.length > 1)
    const sid = para?.sents[0]?.sid ?? ''
    const trans = transOutSchema.parse(await _json('/api/ai/translate', 'POST', { articleId: ITEM_A.id }))
    expect(trans.items.length).toBeGreaterThan(0)
    const look = lookupResSchema.parse(await _json('/api/ai/lookup', 'POST', { word: 'models', articleId: ITEM_A.id, sid }))
    expect(look.lemma).toBe('model')
    const first = cardSavedSchema.parse(await _json('/api/cards', 'POST', { articleId: ITEM_A.id, sid, word: 'models' }))
    const second = cardSavedSchema.parse(await _json('/api/cards', 'POST', { articleId: ITEM_A.id, sid, word: 'learn' }))
    expect(second.merged).toBe(true)
    expect(second.card.id).toBe(first.card.id)
    expect(second.card.targets.map((target) => target.lemma)).toEqual(['model', 'learn'])
    const queue = cardListSchema.parse(await _json('/api/cards?due=1'))
    expect(queue.cards).toHaveLength(1)
    expect(queue.cards[0]?.next.again).toBe('10m')
    const reviewed = reviewOutSchema.parse(await _json(`/api/cards/${first.card.id}/review`, 'POST', { grade: 'good' }))
    expect(reviewed.stats.doneToday).toBe(1)
    const marked = artDetailSchema.parse(await _json(`/api/articles/${ITEM_A.id}`))
    expect(marked.cards[0]?.sid).toBe(sid)
    expect(marked.words.find((word) => word.lemma === 'model')?.cardId).toBe(first.card.id)
    const dropped = cardDropSchema.parse(await _json(`/api/cards/${first.card.id}`, 'DELETE'))
    expect(dropped.card).toBeNull()
  })

  it('excerpts across two articles into the current board, links, lays out and converts to card', async () => {
    const boards = boardListSchema.parse(await _json('/api/boards'))
    expect(boards.boards).toHaveLength(1)
    const artA = artDetailSchema.parse(await _json(`/api/articles/${ITEM_A.id}`))
    const artC = artDetailSchema.parse(await _json(`/api/articles/${ITEM_C.id}`))
    const sentA = artA.paras.find((para) => para.sents.length > 0)
    const sentC = artC.paras.find((para) => para.sents.length > 0)
    const nodeA = nodeSavedSchema.parse(await _json('/api/boards/current/nodes', 'POST', {
      anchor: { articleId: ITEM_A.id, pid: sentA?.pid, sid: sentA?.sents[0]?.sid },
    }))
    const nodeC = nodeSavedSchema.parse(await _json(`/api/boards/${boards.currentId}/nodes`, 'POST', {
      anchor: { articleId: ITEM_C.id, pid: sentC?.pid, sid: sentC?.sents[0]?.sid },
      parentId: nodeA.node.id,
    }))
    expect(nodeA.node.sourceId).toBe('7')
    expect(nodeC.node.sourceId).toBe('9')
    expect(nodeC.edge?.from).toBe(nodeA.node.id)
    expect(nodeA.board.name).not.toBe('')
    const view = boardViewSchema.parse(await _json(`/api/boards/${boards.currentId}/layout`, 'POST'))
    const placedA = view.nodes.find((node) => node.id === nodeA.node.id)
    const placedC = view.nodes.find((node) => node.id === nodeC.node.id)
    expect((placedC?.x ?? 0) > (placedA?.x ?? 0)).toBe(true)
    const converted = nodeCardSchema.parse(await _json(
      `/api/boards/${boards.currentId}/nodes/${nodeC.node.id}/to-card`,
      'POST',
    ))
    expect(converted.node.cardId).toBe(converted.card.id)
    expect(converted.card.sid).toBe(sentC?.sents[0]?.sid)
    const marks = artDetailSchema.parse(await _json(`/api/articles/${ITEM_C.id}`))
    expect(marks.excerpts[0]?.nodeId).toBe(nodeC.node.id)
  })

  it('rejects bad input and unknown API routes with structured errors', async () => {
    const bad = await _call('/api/cards', 'POST', { articleId: '' })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({ code: 'BAD_INPUT' })
    const missing = await _call('/api/articles/nope')
    expect(missing.status).toBe(404)
    const unknown = await _call('/api/unknown')
    expect(unknown.status).toBe(404)
  })

  it('serves static web assets and SPA fallback from WEB_DIST without intercepting /api', async () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-rss-web-'))
    try {
      fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })
      fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root">EasyRSS</div>')
      fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log("ok")')
      process.env.WEB_DIST = dist
      const app = createApp()

      const home = await app.request('/')
      expect(home.status).toBe(200)
      expect(await home.text()).toContain('EasyRSS')

      const asset = await app.request('/assets/app.js')
      expect(asset.status).toBe(200)
      expect(await asset.text()).toContain('ok')

      const spa = await app.request('/read/article-42')
      expect(spa.status).toBe(200)
      expect(await spa.text()).toContain('EasyRSS')

      const apiMiss = await app.request('/api/nope')
      expect(apiMiss.status).toBe(404)
    } finally {
      delete process.env.WEB_DIST
      fs.rmSync(dist, { recursive: true, force: true })
    }
  })
})
