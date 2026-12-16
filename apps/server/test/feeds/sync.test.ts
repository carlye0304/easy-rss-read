import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_SCOPE, RSS_MODE } from '@easy-rss/shared'
import { listArticles, listFeeds, patchArticle } from '@/domains/feeds/application/articles'
import { readConfig } from '@/domains/feeds/application/rss-config'
import { connectRss, syncFeeds } from '@/domains/feeds/application/sync'
import { editPrefs, readPrefs } from '@/domains/feeds/application/prefs'
import { closeDb } from '@/infra/db'
import { ITEM_A, ITEM_B, ITEM_C, SIDEBAR_HTML, routeFetch, rssXml } from './fixtures'

const NOW = 1_800_000_000_000

function _basicRoutes(): typeof fetch {
  return routeFetch({
    'get=f_7': rssXml([ITEM_A, ITEM_B]),
    'get=f_9': rssXml([ITEM_C]),
    'state=2': rssXml([ITEM_A, ITEM_C]),
    'get=s': rssXml([ITEM_B]),
    '/i/': SIDEBAR_HTML,
  })
}

describe('feeds sync (FreshRSS basic auth)', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
    process.env.FRESHRSS_URL = 'https://rss.example.com/'
    process.env.FRESHRSS_USER = 'carl'
    process.env.FRESHRSS_PASS = 'secret'
    process.env.FRESHRSS_API_PASS = ''
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
    delete process.env.FRESHRSS_USER
    delete process.env.FRESHRSS_PASS
  })

  it('syncs feeds and articles with read / starred state and Basic auth header', async () => {
    const fetchMock = vi.fn(_basicRoutes())
    vi.stubGlobal('fetch', fetchMock)
    const res = await syncFeeds(NOW)
    expect(res).toMatchObject({ ok: true, mode: RSS_MODE.BASIC, feeds: 2, added: 3 })
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('Authorization')).toBe(`Basic ${Buffer.from('carl:secret').toString('base64')}`)

    const feeds = listFeeds()
    expect(feeds.unread).toBe(2)
    expect(feeds.starred).toBe(1)
    expect(feeds.feeds[0]).toMatchObject({ id: '7', unread: 1, category: 'AI & Research' })

    const unread = listArticles({ scope: READ_SCOPE.UNREAD })
    expect(unread.articles.map((art) => art.id).sort()).toEqual([ITEM_A.id, ITEM_C.id])
    const starred = listArticles({ scope: READ_SCOPE.STARRED })
    expect(starred.articles[0]).toMatchObject({ id: ITEM_B.id, feedTitle: 'OpenAI News', starred: true })
    expect(listArticles({ q: 'constitution' }).total).toBe(1)
    expect(listArticles({ feedId: '9' }).articles[0]?.readMins).toBe(1)
  })

  it('keeps local read state across re-sync until write-back succeeds', async () => {
    vi.stubGlobal('fetch', vi.fn(_basicRoutes()))
    await syncFeeds(NOW)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })))
    const art = patchArticle(ITEM_A.id, { read: true, readPos: { pid: 'p1', ratio: 0.5 } }, NOW)
    expect(art.read).toBe(true)
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })
    vi.stubGlobal('fetch', vi.fn(_basicRoutes()))
    await syncFeeds(NOW + 1)
    const unread = listArticles({ scope: READ_SCOPE.UNREAD })
    expect(unread.articles.map((item) => item.id)).toEqual([ITEM_C.id])
  })

  it('masks passwords in config and reports auth failures without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 401 })))
    const res = await connectRss({ url: 'https://other.example.com', user: 'eve', pass: 'pw' }, NOW)
    expect(res.ok).toBe(false)
    const config = readConfig()
    expect(config).toMatchObject({ url: 'https://other.example.com', user: 'eve', hasPass: true, from: 'saved' })
    expect(JSON.stringify(config)).not.toContain('pw')
    expect(config.lastError).toContain('rejected')
  })

  it('reports not-configured state', async () => {
    delete process.env.FRESHRSS_USER
    const res = await syncFeeds(NOW)
    expect(res.ok).toBe(false)
    expect(readConfig().from).toBe('none')
  })

  it('stores and merges user prefs', () => {
    expect(readPrefs(NOW).fontSize).toBe(20)
    editPrefs({ hints: ['swipe'], fontSize: 22 }, NOW)
    const next = editPrefs({ hints: ['bubble'], boardId: 'b1' }, NOW + 1)
    expect(next).toMatchObject({ fontSize: 22, boardId: 'b1', hints: ['swipe', 'bubble'] })
    expect(readPrefs(NOW + 2).updatedAt).toBe(NOW + 1)
  })

  it('falls back to /i/?a=rss when sidebar has no feeds and forwards session cookies on write-back', async () => {
    const seenCookies: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const href = input instanceof Request ? input.url : String(input)
      if (href.includes('a=read')) {
        seenCookies.push(new Headers(init?.headers).get('Cookie') ?? '')
        return new Response('ok', { status: 200 })
      }
      if (href.includes('a=rss')) {
        return new Response(rssXml([ITEM_A]), { status: 200 })
      }
      return new Response('<input type="hidden" name="_csrf" value="csrf-cookie" />', {
        status: 200,
        headers: { 'Set-Cookie': 'FreshRSS=sess-42; Path=/; HttpOnly' },
      })
    }))
    const res = await syncFeeds(NOW)
    expect(res).toMatchObject({ ok: true, feeds: 1, added: 1 })
    expect(listFeeds().feeds[0]?.id).toBe('main')
    patchArticle(ITEM_A.id, { read: true }, NOW + 1)
    await new Promise((resolve) => {
      setTimeout(resolve, 25)
    })
    expect(seenCookies).toEqual(['FreshRSS=sess-42'])
  })

  it('attributes extra unread items to feeds by host, bracket tag or domain fallback with zero empty feedTitle', async () => {
    const extraByHost = `
      <item>
        <title>Deep Research</title>
        <link>https://openai.com/news/deep-research</link>
        <dc:creator>Sam</dc:creator>
        <description><![CDATA[<p>Step A &amp;gt; Step B</p>]]></description>
        <guid isPermaLink="false">9001</guid>
      </item>`
    const extraOrphan = `
      <item>
        <title>[Google Developers] Multi-Turn Agentic RL</title>
        <link>https://developers.googleblog.com/rl</link>
        <description><![CDATA[<p>RL agents</p>]]></description>
        <guid isPermaLink="false">9002</guid>
      </item>`
    const unreadXml = `<?xml version="1.0" encoding="UTF-8" ?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>${extraByHost}${extraOrphan}</channel></rss>`
    vi.stubGlobal('fetch', vi.fn(routeFetch({
      'get=f_7': rssXml([ITEM_A]),
      'get=f_9': rssXml([ITEM_C]),
      'state=2': unreadXml,
      'get=s': rssXml([]),
      '/i/': SIDEBAR_HTML,
    })))
    await syncFeeds(NOW)
    const all = listArticles({ scope: READ_SCOPE.ALL }).articles
    expect(all.every((art) => art.feedTitle.trim() !== '')).toBe(true)
    const hostArt = all.find((art) => art.id === '9001')
    expect(hostArt).toMatchObject({ feedId: '7', feedTitle: 'OpenAI News', summary: 'Step A > Step B' })
    const tagArt = all.find((art) => art.id === '9002')
    expect(tagArt?.feedTitle).toBe('Google Developers')
  })
})
