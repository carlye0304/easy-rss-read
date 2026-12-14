import { PARA_KIND } from '@easy-rss/shared'
import type { Para } from '@easy-rss/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanArticle } from '@/domains/ai/application/clean'
import { rawParas, readClean } from '@/domains/ai/application/text'
import { closeDb } from '@/infra/db'
import { hashText } from '@/util/hash'
import { squash } from '@/util/html'

const ARTICLE_HTML = `<html><body>
<nav><a href="/">Home</a> <a href="/blog">Blog</a></nav>
<article>
<h1>Scaling laws for neural language models</h1>
<p>We study empirical scaling laws for language model performance. The loss scales as a power-law with model size, e.g. 1.5B parameters.</p>
<div class="share-buttons"><a>Share on Twitter</a> <a>Share on LinkedIn</a></div>
<h3>Background</h3>
<blockquote><p>Simple ideas often scale.</p></blockquote>
<ul><li>Larger models are more sample-efficient.</li><li>Optimal compute allocation matters.</li></ul>
<pre><code>loss = a * N ** -0.076
print(loss)</code></pre>
<p><img src="https://example.com/fig1.png" alt="Figure 1: loss curves"></p>
<img src="https://feeds.feedburner.com/~r/x/~4/abc" width="1" height="1">
<div><div><span>Plain div text paragraph that should become text.</span></div></div>
<!-- a hidden comment -->
<script>alert("tracking")</script><style>p { color: red }</style>
<div class="related-posts"><h3>Related articles</h3><p>Another post you may like</p></div>
<iframe src="https://ads.example.com/frame"></iframe>
<form><input type="email"><button>Subscribe now</button></form>
</article>
<footer><p>Copyright 2024 Example Corp</p></footer>
</body></html>`

const ALL_TEXT = (paras: Para[]): string => paras.map((para) => para.text).join(' | ')

describe('local clean and raw paragraphs', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
    delete process.env.AI_BASE_URL
    delete process.env.AI_API_KEY
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
    delete process.env.AI_BASE_URL
    delete process.env.AI_API_KEY
  })

  it('removes noise and maps block kinds', () => {
    const { paras, engine } = readClean('a1', ARTICLE_HTML)
    expect(engine).toBe('local')
    const text = ALL_TEXT(paras)
    for (const noise of ['Home', 'Share on', 'Related', 'Copyright', 'Subscribe', 'tracking', 'color: red', 'hidden comment']) {
      expect(text).not.toContain(noise)
    }
    expect(paras.map((para) => para.kind)).toEqual([
      PARA_KIND.TITLE,
      PARA_KIND.TEXT,
      PARA_KIND.SUBTITLE,
      PARA_KIND.QUOTE,
      PARA_KIND.ITEM,
      PARA_KIND.ITEM,
      PARA_KIND.CODE,
      PARA_KIND.IMAGE,
      PARA_KIND.TEXT,
    ])
    const code = paras.find((para) => para.kind === PARA_KIND.CODE)
    expect(code?.text).toBe('loss = a * N ** -0.076\nprint(loss)')
    expect(code?.sents).toEqual([])
    const image = paras.find((para) => para.kind === PARA_KIND.IMAGE)
    expect(image?.src).toBe('https://example.com/fig1.png')
    expect(image?.text).toBe('Figure 1: loss curves')
    expect(image?.sents).toEqual([])
    expect(paras[1]?.sents.map((sent) => sent.sid)).toEqual([`${paras[1]?.pid}-s0`, `${paras[1]?.pid}-s1`])
  })

  it('keeps noise in the raw view but strips scripts and styles', () => {
    const text = ALL_TEXT(rawParas(ARTICLE_HTML))
    expect(text).toContain('Home')
    expect(text).toContain('Copyright 2024')
    expect(text).toContain('Related articles')
    expect(text).not.toContain('tracking')
    expect(text).not.toContain('color: red')
  })

  it('gives the same pid to the same paragraph in raw and clean views', () => {
    const raw = rawParas(ARTICLE_HTML)
    const clean = readClean('a1', ARTICLE_HTML).paras
    const rawByPid = new Map(raw.map((para) => [para.pid, para.text]))
    for (const para of clean) {
      expect(rawByPid.get(para.pid)).toBe(para.text)
    }
    expect(rawParas(ARTICLE_HTML)).toEqual(raw)
    const title = clean[0]
    expect(title?.pid).toBe(`p${hashText(squash(title?.text ?? '').toLowerCase())}`)
  })

  it('suffixes duplicate paragraphs with -2, -3', () => {
    const paras = rawParas('<p>Same text.</p><p>Same   TEXT.</p><p>Same text.</p>')
    const base = paras[0]?.pid ?? ''
    expect(paras.map((para) => para.pid)).toEqual([base, `${base}-2`, `${base}-3`])
  })

  it('keeps a long article body even if its wrapper has a share class', () => {
    const body = Array.from({ length: 30 }, (_, index) => `<p>Paragraph ${index} explains the model in detail.</p>`).join('')
    const paras = readClean('a2', `<div class="post share-enabled">${body}</div>`).paras
    expect(paras).toHaveLength(30)
  })

  it('splits br-separated text and treats plain divs as text', () => {
    const paras = rawParas('<div>First line of text<br><br>Second block here</div>')
    expect(paras.map((para) => [para.kind, para.text])).toEqual([
      [PARA_KIND.TEXT, 'First line of text'],
      [PARA_KIND.TEXT, 'Second block here'],
    ])
  })
})

describe('cleanArticle', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
    delete process.env.AI_BASE_URL
    delete process.env.AI_API_KEY
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
    delete process.env.AI_BASE_URL
    delete process.env.AI_API_KEY
  })

  it('falls back to local clean without LLM and caches it', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const out = await cleanArticle({ articleId: 'a1', html: ARTICLE_HTML })
    expect(out.engine).toBe('local')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(readClean('a1', ARTICLE_HTML)).toEqual({ paras: out.paras, engine: 'local' })
  })

  it('uses LLM picks, keeps raw pids and caches the result', async () => {
    process.env.AI_BASE_URL = 'https://llm.example.com/v1/'
    process.env.AI_API_KEY = 'test-key'
    const raw = rawParas(ARTICLE_HTML)
    const titleAt = raw.findIndex((para) => para.text.startsWith('Scaling laws'))
    const quoteAt = raw.findIndex((para) => para.text.startsWith('Simple ideas'))
    const content = JSON.stringify({ keep: [{ i: titleAt, kind: 'title' }, { i: quoteAt, kind: 'text' }] })
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe('https://llm.example.com/v1/chat/completions')
      return Response.json({ choices: [{ message: { content: `\`\`\`json\n${content}\n\`\`\`` } }] })
    })
    vi.stubGlobal('fetch', fetchMock)
    const out = await cleanArticle({ articleId: 'a1', html: ARTICLE_HTML })
    expect(out.engine).toBe('llm')
    expect(out.paras.map((para) => para.pid)).toEqual([raw[titleAt]?.pid, raw[quoteAt]?.pid])
    expect(out.paras[1]?.kind).toBe(PARA_KIND.TEXT)
    expect(readClean('a1', ARTICLE_HTML).engine).toBe('llm')
    await cleanArticle({ articleId: 'a1', html: ARTICLE_HTML })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to local clean when the LLM fails', async () => {
    process.env.AI_BASE_URL = 'https://llm.example.com/v1'
    process.env.AI_API_KEY = 'test-key'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    const out = await cleanArticle({ articleId: 'a1', html: ARTICLE_HTML, force: true })
    expect(out.engine).toBe('local')
    expect(out.paras.length).toBeGreaterThan(5)
  })
})
