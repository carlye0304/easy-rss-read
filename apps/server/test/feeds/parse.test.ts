import { describe, expect, it } from 'vitest'
import { parseRss, parseSidebar, readCsrf } from '@/gateway/rss-parse'
import { ITEM_A, ITEM_B, SIDEBAR_HTML, rssXml } from './fixtures'

describe('FreshRSS wire parsing', () => {
  it('parses RSS 2.0 items with CDATA content, entities and numeric guid', () => {
    const items = parseRss(rssXml([ITEM_A, ITEM_B]))
    expect(items).toHaveLength(2)
    const first = items[0]
    expect(first?.id).toBe(ITEM_A.id)
    expect(first?.title).toBe('Scaling laws & alignment')
    expect(first?.author).toBe('Ada Lovelace')
    expect(first?.url).toBe(`https://example.com/${ITEM_A.id}`)
    expect(first?.html).toContain('<b>fast</b>')
    expect(first?.pubAt).toBe(new Date('2026-12-14T10:00:00Z').getTime())
  })

  it('parses sidebar feeds, categories, unread counts and favicons', () => {
    const feeds = parseSidebar(SIDEBAR_HTML, 'https://rss.example.com')
    expect(feeds.map((feed) => feed.id)).toEqual(['7', '9'])
    expect(feeds[0]).toMatchObject({
      title: 'OpenAI News',
      category: 'AI & Research',
      unread: 2,
      siteUrl: 'https://openai.com/news/',
      iconUrl: 'https://rss.example.com/f.php?h=abc',
    })
    expect(feeds[1]?.iconUrl).toBe('')
  })

  it('reads the CSRF token used for write-back', () => {
    expect(readCsrf(SIDEBAR_HTML)).toBe('csrf-123')
    expect(readCsrf('<script>{"context":{"csrf":"tok-9"}}</script>')).toBe('tok-9')
  })

  it('decodes double-escaped HTML entities in RSS titles and bodies', () => {
    const items = parseRss(rssXml([{
      id: 'dbl-1',
      title: 'A &amp;gt; B &amp;quot;Agent&amp;quot;',
      body: '<p> Pipeline A &amp;gt; B &amp;#39;works&amp;#39; </p>',
    }]))
    expect(items[0]?.title).toBe('A > B "Agent"')
  })
})
