import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_SCOPE, RSS_MODE } from '@easy-rss/shared'
import { listArticles, listFeeds, patchArticle } from '@/domains/feeds/application/articles'
import { readConfig } from '@/domains/feeds/application/rss-config'
import { connectRss } from '@/domains/feeds/application/sync'
import { closeDb } from '@/infra/db'
import { routeFetch } from './fixtures'

const NOW = 1_800_000_000_000

const GREADER_SUBS = JSON.stringify({
  subscriptions: [
    {
      id: 'feed/42',
      title: 'Google Research',
      url: 'https://research.google/rss',
      htmlUrl: 'https://research.google',
      iconUrl: 'https://research.google/favicon.ico',
      categories: [{ label: 'Research' }],
    },
  ],
})

const GREADER_COUNTS = JSON.stringify({
  unreadcounts: [{ id: 'feed/42', count: 1 }],
})

const GREADER_STREAM = JSON.stringify({
  items: [
    {
      id: 'tag:google.com,2005:reader/item/0000000000000064',
      title: 'Attention Mechanisms at Scale',
      published: 1_700_000_000,
      author: 'Jeff Dean',
      canonical: [{ href: 'https://research.google/posts/100' }],
      categories: [],
      origin: { streamId: 'feed/42', title: 'Google Research' },
      content: { content: '<p>Transformers scale smoothly across compute budgets.</p>' },
    },
    {
      id: 'tag:google.com,2005:reader/item/0000000000000065',
      title: 'Starred Read Paper',
      published: 1_700_000_100,
      author: 'Noam Shazeer',
      alternate: [{ href: 'https://research.google/posts/101' }],
      categories: [
        'user/-/state/com.google/read',
        'user/-/state/com.google/starred',
      ],
      origin: { streamId: 'feed/42', title: 'Google Research' },
      summary: { content: '<p>Mixture of experts improves routing efficiency.</p>' },
    },
  ],
})

describe('feeds sync (FreshRSS GReader API)', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
  })

  it('switches to GReader mode when apiPass is set and syncs + writes back edit-tag', async () => {
    const calls: string[] = []
    const stub = routeFetch({
      '/accounts/ClientLogin': 'SID=1\nAuth=greader-tok-99\n',
      '/subscription/list': GREADER_SUBS,
      '/unread-count': GREADER_COUNTS,
      '/stream/contents/user/-/state/com.google/starred': JSON.stringify({ items: [] }),
      '/stream/contents/reading-list': GREADER_STREAM,
      '/reader/api/0/token': 'edit-tok-77',
      '/reader/api/0/edit-tag': 'OK',
    })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const href = input instanceof Request ? input.url : String(input)
      calls.push(`${init?.method ?? 'GET'} ${href} ${String(init?.body ?? '')}`)
      return stub(input, init)
    }))

    const sync = await connectRss({
      url: 'https://rss.spiralpuff.com/',
      user: 'carl',
      pass: 'web-pass',
      apiPass: 'api-secret',
    }, NOW)
    expect(sync).toMatchObject({ ok: true, mode: RSS_MODE.GREADER, feeds: 1, added: 2 })

    const config = readConfig()
    expect(config).toMatchObject({
      mode: RSS_MODE.GREADER,
      hasPass: true,
      hasApiPass: true,
    })
    expect(JSON.stringify(config)).not.toContain('api-secret')
    expect(JSON.stringify(config)).not.toContain('web-pass')

    expect(listFeeds().feeds[0]).toMatchObject({
      id: '42',
      title: 'Google Research',
      category: 'Research',
      unread: 1,
    })
    expect(listArticles({ scope: READ_SCOPE.UNREAD }).articles.map((art) => art.id)).toEqual(['100'])
    expect(listArticles({ scope: READ_SCOPE.STARRED }).articles.map((art) => art.id)).toEqual(['101'])

    patchArticle('100', { read: true, starred: true }, NOW + 1)
    await new Promise((resolve) => {
      setTimeout(resolve, 25)
    })
    expect(calls.some((line) => line.includes('/edit-tag') && line.includes('0000000000000064'))).toBe(true)
  })
})
