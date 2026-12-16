import { z } from 'zod'
import { log } from '@/infra/logger'

export interface DictEntry {
  ipa: string
  pos: string
  audio: string
  gloss: string
}

const DICT_URL = 'https://api.dictionaryapi.dev/api/v2/entries/en/'
const DICT_TIMEOUT_MS = 6000
const NOT_FOUND = 404
const SLASH_RE = /^\/|\/$/g
const PROTOCOL_LESS = '//'
const HTTPS = 'https:'

const POS_SHORT: ReadonlyMap<string, string> = new Map([
  ['noun', 'n.'],
  ['verb', 'v.'],
  ['adjective', 'adj.'],
  ['adverb', 'adv.'],
  ['pronoun', 'pron.'],
  ['preposition', 'prep.'],
  ['conjunction', 'conj.'],
  ['interjection', 'int.'],
  ['abbreviation', 'abbr.'],
])

const phoneticSchema = z.object({
  text: z.string().optional(),
  audio: z.string().optional(),
})

const meaningSchema = z.object({
  partOfSpeech: z.string(),
  definitions: z.array(z.object({ definition: z.string() })),
})

const entrySchema = z.object({
  phonetic: z.string().optional(),
  phonetics: z.array(phoneticSchema).default([]),
  meanings: z.array(meaningSchema).default([]),
})

const dictSchema = z.array(entrySchema).min(1)

// 免费英文词典：取音标、词性、发音音频与首条英文释义；查不到或网络失败返回 null
export async function fetchEntry(lemma: string): Promise<DictEntry | null> {
  try {
    const res = await fetch(`${DICT_URL}${encodeURIComponent(lemma)}`, {
      signal: AbortSignal.timeout(DICT_TIMEOUT_MS),
    })
    if (!res.ok) {
      _logMiss(res.status, lemma)
      return null
    }
    const parsed = dictSchema.safeParse(await res.json())
    return parsed.success ? _toEntry(parsed.data) : null
  } catch (cause) {
    log.warn('dictionary lookup failed', { lemma, reason: String(cause) })
    return null
  }
}

function _toEntry(entries: z.infer<typeof dictSchema>): DictEntry {
  const phonetics = entries.flatMap((entry) => entry.phonetics)
  const meanings = entries.flatMap((entry) => entry.meanings)
  const first = meanings[0]
  return {
    ipa: _ipaOf(entries),
    pos: first ? (POS_SHORT.get(first.partOfSpeech) ?? first.partOfSpeech) : '',
    audio: _audioOf(phonetics),
    gloss: first?.definitions[0]?.definition ?? '',
  }
}

function _ipaOf(entries: z.infer<typeof dictSchema>): string {
  const head = entries.find((entry) => entry.phonetic)?.phonetic
  const ipa = head ?? entries.flatMap((entry) => entry.phonetics).find((item) => item.text)?.text ?? ''
  return ipa.trim().replace(SLASH_RE, '')
}

function _audioOf(phonetics: z.infer<typeof phoneticSchema>[]): string {
  const audio = phonetics.find((item) => item.audio)?.audio ?? ''
  return audio.startsWith(PROTOCOL_LESS) ? `${HTTPS}${audio}` : audio
}

function _logMiss(status: number, lemma: string): void {
  if (status !== NOT_FOUND) {
    log.warn('dictionary lookup rejected', { lemma, status })
  }
}
