import { PARA_KIND, WORD_STATE } from '@easy-rss/shared'
import type { CardMark, ExcerptMark, ParaKind, WordMark, WordState } from '@easy-rss/shared'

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
}

export function isProseKind(kind: ParaKind): boolean {
  return CLICKABLE_KINDS.has(kind)
}

// 把英文句子切成「可点单词 + 原样标点空白」序列，不破坏原始排版字符
export function splitWords(sentence: string): WordPiece[] {
  const out: WordPiece[] = []
  let cursor = 0
  for (const hit of sentence.matchAll(WORD_RE)) {
    const start = hit.index
    const word = hit[0]
    if (start > cursor) {
      out.push({ text: sentence.slice(cursor, start), lower: null })
    }
    out.push({ text: word, lower: word.toLowerCase() })
    cursor = start + word.length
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
