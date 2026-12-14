import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupWord } from '@/domains/ai/application/lookup'
import { readLooks } from '@/domains/ai/application/text'
import { closeDb, db } from '@/infra/db'

const DICT_HOST = 'api.dictionaryapi.dev'
const GOOGLE_HOST = 'translate.googleapis.com'

const DICT_BODY = [
  {
    word: 'model',
    phonetic: '/ˈmɒd(ə)l/',
    phonetics: [{ text: '/ˈmɒd(ə)l/', audio: '//ssl.gstatic.com/dictionary/model.mp3' }],
    meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A simplified representation.' }] }],
  },
]

function onlineFetch(): ReturnType<typeof vi.fn> {
  return vi.fn(async (url: string) => {
    if (url.includes(DICT_HOST)) {
      expect(url.endsWith('/model')).toBe(true)
      return Response.json(DICT_BODY)
    }
    expect(url).toContain(GOOGLE_HOST)
    const query = new URL(url).searchParams.get('q')
    if (query === 'model') {
      return Response.json([[['模型', 'model', null, null, 10]], null, 'en'])
    }
    return Response.json([[['我们训练了多个模型。', 'We trained several models.', null, null, 10]], null, 'en'])
  })
}

describe('lookupWord', () => {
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

  it('lemmatizes, fetches dictionary + translations, writes word_cache and counts looks', async () => {
    const fetchMock = onlineFetch()
    vi.stubGlobal('fetch', fetchMock)
    const info = await lookupWord({ word: 'Models', sentence: 'We trained several models.' })
    expect(info).toEqual({
      word: 'Models',
      lemma: 'model',
      ipa: 'ˈmɒd(ə)l',
      pos: 'n.',
      meaning: '模型',
      sentTrans: '我们训练了多个模型。',
      looks: 1,
      audio: 'https://ssl.gstatic.com/dictionary/model.mp3',
      engine: 'online',
    })
    const row = db().prepare('SELECT key, lemma, ipa, meaning, engine FROM word_cache').get()
    expect(row).toEqual({ key: 'model', lemma: 'model', ipa: 'ˈmɒd(ə)l', meaning: '模型', engine: 'online' })

    const again = await lookupWord({ word: 'model', sentence: 'We trained several models.' })
    expect(again.looks).toBe(2)
    const dictCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes(DICT_HOST))
    expect(dictCalls).toHaveLength(1)
    expect(readLooks(['model', 'unseen'])).toEqual(new Map([['model', 2]]))
  })

  it('falls back to the local lexicon when offline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    const info = await lookupWord({ word: 'gradients', sentence: '' })
    expect(info).toMatchObject({ lemma: 'gradient', pos: 'n.', meaning: '梯度', looks: 1, engine: 'local', sentTrans: '' })
    expect(info.ipa).not.toBe('')
  })

  it('prefers the LLM for the in-context meaning', async () => {
    process.env.AI_BASE_URL = 'https://llm.example.com/v1'
    process.env.AI_API_KEY = 'test-key'
    const base = onlineFetch()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!url.includes('llm.example.com')) {
          return base(url, init)
        }
        const prompt = String(init?.body)
        const content = prompt.includes('Translate each')
          ? '{"items":["我们训练了多个模型。"]}'
          : '{"meaning":"（机器学习）模型"}'
        return Response.json({ choices: [{ message: { content } }] })
      }),
    )
    const info = await lookupWord({ word: 'models', sentence: 'We trained several models.' })
    expect(info.meaning).toBe('（机器学习）模型')
    expect(info.engine).toBe('llm')
    expect(info.sentTrans).toBe('我们训练了多个模型。')
  })

  it('keeps AI terminology consistent across word gloss and Google sentence translation', async () => {
    const sentence = "If you don't have these, no amount of polish from agents will save it."
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes(DICT_HOST)) {
          return Response.json([{ word: 'agent', phonetic: '/ˈeɪdʒənt/', phonetics: [], meanings: [] }])
        }
        const query = new URL(url).searchParams.get('q')
        if (query === 'agent') {
          return Response.json([[['代理人', 'agent', null, null, 10]], null, 'en'])
        }
        return Response.json([[['如果你没有这些，中介再多的抛光也救不了它。', sentence, null, null, 10]], null, 'en'])
      }),
    )
    const info = await lookupWord({ word: 'agents', sentence })
    expect(info.meaning).toBe('智能体；代理')
    expect(info.sentTrans).toBe('如果你没有这些，智能体再多的抛光也救不了它。')
  })
})
