import type { Para } from '@easy-rss/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { translateParas, translateText } from '@/domains/ai/application/translate'
import { closeDb, db } from '@/infra/db'

type Seg = [string, string]

const GOOGLE_HOST = 'translate.googleapis.com'

function googleReply(segs: Seg[]): Response {
  return Response.json([segs.map(([trans, src]) => [trans, src, null, null, 10]), null, 'en'])
}

function queryOf(url: string): string {
  return new URL(url).searchParams.get('q') ?? ''
}

function cacheRows(): { src: string; trans: string; engine: string }[] {
  return db().prepare('SELECT src, trans, engine FROM trans_cache ORDER BY src').all() as {
    src: string
    trans: string
    engine: string
  }[]
}

describe('translateText', () => {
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

  it('translates online with one request per paragraph and caches each sentence', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain(GOOGLE_HOST)
      expect(url).toContain('tl=zh-CN')
      expect(queryOf(url)).toBe('Neural networks learn.\nModels scale.')
      return googleReply([
        ['神经网络会学习。\n', 'Neural networks learn.\n'],
        ['模型会扩展。', 'Models scale.'],
      ])
    })
    vi.stubGlobal('fetch', fetchMock)
    const out = await translateText('Neural networks learn. Models scale.')
    expect(out).toEqual({ text: '神经网络会学习。模型会扩展。', engine: 'online' })
    expect(cacheRows()).toEqual([
      { src: 'Models scale.', trans: '模型会扩展。', engine: 'online' },
      { src: 'Neural networks learn.', trans: '神经网络会学习。', engine: 'online' },
    ])
    const again = await translateText('Neural networks learn. Models scale.')
    expect(again.text).toBe(out.text)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to the local dictionary when every engine fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    const out = await translateText('The model is trained on data.')
    expect(out.engine).toBe('local')
    expect(out.text).toContain('模型')
    expect(out.text).toContain('数据')
    expect(cacheRows()[0]?.engine).toBe('local')
  })

  it('retries online for sentences that only have a local translation cached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('busy', { status: 429 })),
    )
    expect((await translateText('The model works.')).engine).toBe('local')
    vi.stubGlobal('fetch', vi.fn(async () => googleReply([['模型有效。', 'The model works.']])))
    expect(await translateText('The model works.')).toEqual({ text: '模型有效。', engine: 'online' })
  })

  it('uses the LLM first when configured', async () => {
    process.env.AI_BASE_URL = 'https://llm.example.com/v1'
    process.env.AI_API_KEY = 'test-key'
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://llm.example.com/v1/chat/completions')
      const body = JSON.parse(String(init?.body)) as { messages: { content: string }[] }
      const items = (JSON.parse(body.messages[1]?.content ?? '{}') as { items: string[] }).items
      expect(items).toEqual(['Agents use tools.'])
      return Response.json({ choices: [{ message: { content: '{"items":["智能体会使用工具。"]}' } }] })
    })
    vi.stubGlobal('fetch', fetchMock)
    expect(await translateText('Agents use tools.')).toEqual({ text: '智能体会使用工具。', engine: 'llm' })
  })
})

describe('translateParas', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
    delete process.env.AI_BASE_URL
    delete process.env.AI_API_KEY
  })

  afterEach(() => {
    closeDb()
    vi.unstubAllGlobals()
  })

  const paras: Para[] = [
    {
      pid: 'pa',
      kind: 'text',
      text: 'First sentence here. Second one.',
      sents: [
        { sid: 'pa-s0', text: 'First sentence here.' },
        { sid: 'pa-s1', text: 'Second one.' },
      ],
    },
    { pid: 'pc', kind: 'code', text: 'npm install', sents: [] },
    { pid: 'pb', kind: 'title', text: 'Title', sents: [{ sid: 'pb-s0', text: 'Title' }] },
  ]

  it('aligns segments back to sentences when line counts differ, skipping code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (queryOf(url) === 'Title') {
          return googleReply([['标题', 'Title']])
        }
        return googleReply([
          ['第一句。', 'First sentence here. '],
          ['第二句。', 'Second one.'],
        ])
      }),
    )
    const out = await translateParas({ paras })
    expect(out.engine).toBe('online')
    expect(out.items).toEqual([
      {
        pid: 'pa',
        trans: '第一句。第二句。',
        sents: [
          { sid: 'pa-s0', trans: '第一句。' },
          { sid: 'pa-s1', trans: '第二句。' },
        ],
      },
      { pid: 'pb', trans: '标题', sents: [{ sid: 'pb-s0', trans: '标题' }] },
    ])
  })

  it('only translates the requested pids', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => googleReply([['标题', 'Title']])))
    const out = await translateParas({ paras, pids: ['pb'] })
    expect(out.items.map((item) => item.pid)).toEqual(['pb'])
  })

  it('skips network calls when paragraphs or sentences are already Chinese', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const zhText = '本文介绍了 Claude 4 与 OpenAI o3 在基准测试上的表现。'
    const single = await translateText(zhText)
    expect(single.text).toBe(zhText)
    const zhPara: Para = {
      pid: 'pzh',
      kind: 'text',
      text: zhText,
      sents: [{ sid: 'pzh-s0', text: zhText }],
    }
    const multi = await translateParas({ paras: [zhPara] })
    expect(multi.items[0]?.trans).toBe(zhText)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
