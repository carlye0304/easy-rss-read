import { PARA_KIND, WORD_STATE } from '@easy-rss/shared'
import type { CardMark, ExcerptMark, ParaKind, WordMark, WordState } from '@easy-rss/shared'
import { matchPhrase } from '@/domain/phrases'
import type { RawTok } from '@/domain/phrases'

const WORD_RE = /[A-Za-z]{2,}(?:['-][A-Za-z0-9]+)*/g
const CHARS_PER_LINE = 74
const MIN_LINES = 1
const MAX_LINES = 5

const CLICKABLE_KINDS: ReadonlySet<ParaKind> = new Set([
  PARA_KIND.TEXT,
  PARA_KIND.QUOTE,
  PARA_KIND.ITEM,
  PARA_KIND.SUBTITLE,
])

export interface WordPiece {
  readonly text: string
  readonly lower: string | null
  readonly phrase?: boolean
}

export function isProseKind(kind: ParaKind): boolean {
  return CLICKABLE_KINDS.has(kind)
}

// 把英文句子切成「预划分词组 / 可点单词 + 原样标点空白」序列，不破坏原始排版字符
export function splitWords(sentence: string, chunkPhrases = true): WordPiece[] {
  const toks = _scanWords(sentence)
  const out: WordPiece[] = []
  let cursor = 0
  let i = 0
  while (i < toks.length) {
    const span = chunkPhrases ? matchPhrase(sentence, toks, i) : 1
    const first = toks[i]!
    const last = toks[i + span - 1]!
    if (first.start > cursor) {
      out.push({ text: sentence.slice(cursor, first.start), lower: null })
    }
    const text = sentence.slice(first.start, last.end)
    out.push({ text, lower: text.toLowerCase(), phrase: span > 1 || undefined })
    cursor = last.end
    i += span
  }
  if (cursor < sentence.length) {
    out.push({ text: sentence.slice(cursor), lower: null })
  }
  return out
}

export function indexMarks(marks: readonly WordMark[]): ReadonlyMap<string, WordMark> {
  const map = new Map<string, WordMark>()
  for (const mark of marks) {
    const lemma = mark.lemma.toLowerCase()
    if (!map.has(lemma)) {
      map.set(lemma, mark)
    }
    map.set(mark.word.toLowerCase(), mark)
  }
  return map
}

// 已掌握（≥21天）返回空串，标记自动消失不再打扰阅读
export function wordClass(state: WordState | undefined): string {
  if (!state || state === WORD_STATE.MASTERED) {
    return ''
  }
  return state
}

export function findExcerpt(
  list: readonly ExcerptMark[],
  pid: string,
  sid: string,
  boardId: string | null,
): ExcerptMark | undefined {
  if (!boardId) {
    return undefined
  }
  return list.find((item) => (
    item.boardId === boardId
    && (item.sid === sid || (item.sid === null && item.pid === pid))
  ))
}

export function findCardMark(
  list: readonly CardMark[],
  sid: string,
): CardMark | undefined {
  return list.find((item) => item.sid === sid)
}

export function estLines(text: string): number {
  const lines = Math.round(text.length / CHARS_PER_LINE)
  return Math.min(MAX_LINES, Math.max(MIN_LINES, lines))
}

function _scanWords(sentence: string): RawTok[] {
  const toks: RawTok[] = []
  for (const hit of sentence.matchAll(WORD_RE)) {
    const raw = hit[0]
    toks.push({ start: hit.index, end: hit.index + raw.length, raw, lower: raw.toLowerCase() })
  }
  return toks
}
