import { squash } from '@/util/html'
import { lemmatize } from './lemma'
import { findEntry } from './lexicon'

export interface TransSeg {
  src: string
  trans: string
}

const NEWLINE = '\n'
const NEWLINE_RE = /\n/g
const SPACE = ' '
const SENSE_JOIN = '；'
const MEANING_SEP_RE = /[；;，,]/
const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g
const CJK_CHAR_RE = /[\u3400-\u9FFF]/g
const EN_WORD_RE = /[A-Za-z]{2,}/g
const LATIN_END_RE = /[A-Za-z0-9]$/
const LATIN_START_RE = /^[A-Za-z0-9]/
const CJK_GAP_RE = /(?<=[\u3400-\u9FFF）】」]) +(?=[\u3400-\u9FFF（【「])/g
const PAIR_SEP = ':'
const WORD_SPLIT_RE = /\s+/
const AGENT_EN_RE = /\bagents?\b/i
const HUMAN_AGENT_RE = /\b(estate|travel|insurance|broker|secret|fbi|cia|customs)\b/i
const AGENT_MIS_RE = /代理商|代理人|中介|经纪人|特工/g
const AGENT_ZH = '智能体'
const TOKEN_EN_RE = /\btokens?\b/i
const LLM_CTX_RE = /\b(llm|model|context|prompt|window|embed|attention|inference|input|output)\b/i
const CRYPTO_RE = /\b(crypto|blockchain|coin|nft)\b/i
const TOKEN_MIS_RE = /代币/g
const TOKEN_ZH = '词元'
const DUAL_SENSE_MIN = 2

const FUNCTION_TEXT = `
the:- a:- an:- of:的 and:和 or:或 but:但 to:- in:在 on:在 at:在 for:为 with:与
by:由 from:从 as:作为 is:是 are:是 was:是 were:是 be:是 been:- it:它 its:它的
this:这 that:那 these:这些 those:那些 we:我们 our:我们的 you:你 your:你的
they:他们 their:他们的 he:他 she:她 not:不 no:没有 can:能 will:将 would:会
should:应该 may:可能 more:更多 most:最 than:比 into:进入 about:关于 how:如何
what:什么 which:哪个 who:谁 when:当 if:如果 all:所有 new:新的 also:也
`
const SKIP_MARK = '-'

const FUNCTION_WORDS: ReadonlyMap<string, string> = new Map(
  FUNCTION_TEXT.trim()
    .split(WORD_SPLIT_RE)
    .map((pair) => {
      const [word = '', zh = ''] = pair.split(PAIR_SEP)
      return [word, zh]
    }),
)

export function isChineseText(text: string): boolean {
  const cjk = text.match(CJK_CHAR_RE)?.length ?? 0
  if (cjk === 0) {
    return false
  }
  const latin = text.match(EN_WORD_RE)?.length ?? 0
  return cjk >= latin
}

export function polishTechTrans(src: string, trans: string): string {
  let out = trans
  if (AGENT_EN_RE.test(src) && !HUMAN_AGENT_RE.test(src)) {
    out = out.replace(AGENT_MIS_RE, AGENT_ZH)
  }
  if (TOKEN_EN_RE.test(src) && LLM_CTX_RE.test(src) && !CRYPTO_RE.test(src)) {
    out = out.replace(TOKEN_MIS_RE, TOKEN_ZH)
  }
  return out
}

export function mergeAiGloss(aiMeaning: string, online: string | null): string {
  const clean = online?.trim() ?? ''
  if (!clean) {
    return aiMeaning
  }
  const parts = aiMeaning.split(MEANING_SEP_RE).map((part) => part.trim()).filter(Boolean)
  if (parts.some((part) => clean.includes(part) || part.includes(clean))) {
    return aiMeaning
  }
  if (parts.length >= DUAL_SENSE_MIN) {
    return aiMeaning
  }
  return `${aiMeaning}${SENSE_JOIN}${clean}`
}

// Google 结果按行拆不回去时，按原文片段在拼接串里的位置把译文分配回对应句子
export function alignSegments(lines: string[], segs: TransSeg[]): string[] {
  const whole = segs.map((seg) => seg.trans).join('')
  const split = whole.split(NEWLINE)
  if (split.length === lines.length) {
    return split.map((line) => line.trim())
  }
  return _alignBySource(lines, segs)
}

// 联网翻译全部失败时的本地译法：科技词典逐词释义，查不到的词保留英文
export function glossText(text: string): string {
  const glossed = text.replace(WORD_RE, (word) => _glossWord(word))
  return squash(glossed).replace(CJK_GAP_RE, '')
}

export function joinTrans(parts: string[]): string {
  return parts.reduce((joined, part) => {
    const text = part.trim()
    if (!joined || !text) {
      return joined || text
    }
    const gap = LATIN_END_RE.test(joined) && LATIN_START_RE.test(text) ? SPACE : ''
    return `${joined}${gap}${text}`
  }, '')
}

function _alignBySource(lines: string[], segs: TransSeg[]): string[] {
  const joined = lines.join(NEWLINE)
  const starts = _lineStarts(lines)
  const out = lines.map(() => '')
  let cursor = 0
  for (const seg of segs) {
    const src = seg.src.trim()
    const found = src ? joined.indexOf(src, cursor) : -1
    const at = found < 0 ? cursor : found
    const row = _rowAt(starts, at)
    out[row] = `${out[row] ?? ''}${seg.trans.replace(NEWLINE_RE, '')}`
    cursor = found < 0 ? cursor : found + src.length
  }
  return out.map((line) => line.trim())
}

function _lineStarts(lines: string[]): number[] {
  const starts: number[] = []
  let offset = 0
  for (const line of lines) {
    starts.push(offset)
    offset += line.length + NEWLINE.length
  }
  return starts
}

function _rowAt(starts: number[], at: number): number {
  let row = 0
  for (const [index, start] of starts.entries()) {
    if (start <= at) {
      row = index
    }
  }
  return row
}

function _glossWord(word: string): string {
  const lower = word.toLowerCase()
  const zh = FUNCTION_WORDS.get(lower)
  if (zh !== undefined) {
    return zh === SKIP_MARK ? '' : zh
  }
  const entry = findEntry(lemmatize(lower))
  if (!entry) {
    return word
  }
  return entry.meaning.split(MEANING_SEP_RE)[0] ?? word
}
