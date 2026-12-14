import { AI_ENGINE } from '@easy-rss/shared'
import type { AiEngine } from '@easy-rss/shared'
import { lemmatize } from '@/domains/ai/domain/lemma'
import { findAiEntry, findEntry } from '@/domains/ai/domain/lexicon'
import { mergeAiGloss } from '@/domains/ai/domain/local-trans'
import { bumpLooks, readWord, saveWord, selectLooks } from '@/domains/ai/infrastructure/word-store'
import type { WordRow } from '@/domains/ai/infrastructure/word-store'
import { fetchEntry } from '@/gateway/dict'
import { llmGloss, llmReady } from '@/gateway/llm'
import { googleTranslate } from '@/gateway/translate'
import { hashText } from '@/util/hash'
import { translateText } from './translate'

export interface WordInfo {
  word: string
  lemma: string
  ipa: string
  pos: string
  meaning: string
  sentTrans: string
  looks: number
  audio: string
  engine: AiEngine
}

export interface LookupInput {
  word: string
  sentence?: string
  countLook?: boolean
}

const EMPTY_ENTRY = Object.freeze({
  ipa: '',
  pos: '',
  meaning: '',
})
const CTX_SEP = '@'

interface Sense {
  meaning: string
  engine: AiEngine
}

export async function lookupWord(input: LookupInput): Promise<WordInfo> {
  const word = input.word.trim()
  const lemma = lemmatize(word)
  const sentence = (input.sentence ?? '').trim()
  const base = await _loadBase(lemma)
  const ctxKey = sentence ? `${lemma}${CTX_SEP}${hashText(sentence)}` : ''
  const [sense, sentTrans] = await Promise.all([
    _senseOf(word, base, sentence, ctxKey),
    _sentTrans(sentence),
  ])
  const now = Date.now()
  _persistSense(base, sense, ctxKey, now)
  return {
    word,
    lemma,
    ipa: base.ipa,
    pos: base.pos,
    meaning: sense.meaning,
    sentTrans,
    looks: _countLook(lemma, input.countLook, now),
    audio: base.audio,
    engine: sense.engine,
  }
}

async function _loadBase(lemma: string): Promise<WordRow> {
  const cached = readWord(lemma)
  if (cached && cached.engine !== AI_ENGINE.LOCAL) {
    return cached
  }
  return _freshWord(lemma)
}

function _persistSense(base: WordRow, sense: Sense, ctxKey: string, now: number): void {
  saveWord({ ...base, meaning: base.meaning || sense.meaning }, now)
  if (ctxKey && sense.meaning && sense.meaning !== base.meaning) {
    saveWord({ ...base, meaning: sense.meaning, engine: sense.engine }, now, ctxKey)
  }
}

function _countLook(lemma: string, countLook: boolean | undefined, now: number): number {
  if (countLook === false) {
    return selectLooks([lemma]).get(lemma) ?? 0
  }
  return bumpLooks(lemma, now)
}

async function _freshWord(lemma: string): Promise<WordRow> {
  const [dict, online] = await Promise.all([fetchEntry(lemma), _onlineMeaning(lemma)])
  const local = findEntry(lemma) ?? EMPTY_ENTRY
  const fromDict = dict ?? EMPTY_ENTRY
  return {
    lemma,
    ipa: fromDict.ipa || local.ipa,
    pos: fromDict.pos || local.pos,
    meaning: _pickMeaning(lemma, local.meaning, online),
    audio: dict?.audio ?? '',
    engine: online ? AI_ENGINE.ONLINE : AI_ENGINE.LOCAL,
  }
}

function _pickMeaning(lemma: string, fallback: string, online: string | null): string {
  const aiTerm = findAiEntry(lemma)
  if (aiTerm) {
    return mergeAiGloss(aiTerm.meaning, online)
  }
  return online ?? fallback
}

async function _onlineMeaning(lemma: string): Promise<string | null> {
  const segs = await googleTranslate(lemma)
  const text = segs?.map((seg) => seg.trans).join('').trim() ?? ''
  if (!text || text.toLowerCase() === lemma.toLowerCase()) {
    return null
  }
  return text
}

async function _senseOf(word: string, base: WordRow, sentence: string, ctxKey: string): Promise<Sense> {
  if (ctxKey) {
    const saved = readWord(ctxKey)
    if (saved && saved.engine !== AI_ENGINE.LOCAL && saved.meaning) {
      return { meaning: saved.meaning, engine: saved.engine }
    }
  }
  if (llmReady() && sentence) {
    const meaning = await llmGloss({ word, lemma: base.lemma, sentence })
    if (meaning) {
      return { meaning, engine: AI_ENGINE.LLM }
    }
  }
  return { meaning: base.meaning, engine: base.engine }
}

async function _sentTrans(sentence: string): Promise<string> {
  if (!sentence) {
    return ''
  }
  const out = await translateText(sentence)
  return out.text
}
