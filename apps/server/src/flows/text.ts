import type { Para, Sentence } from '@easy-rss/shared'

export interface SentHit {
  readonly para: Para
  readonly sent: Sentence
}

const STOP_WORDS = new Set([
  'about',
  'after',
  'again',
  'also',
  'because',
  'before',
  'being',
  'between',
  'could',
  'every',
  'their',
  'there',
  'these',
  'those',
  'through',
  'under',
  'where',
  'which',
  'while',
  'would',
])
const MIN_HARD_LEN = 5

export function findSentence(lists: readonly (readonly Para[])[], sid: string): SentHit | null {
  for (const paras of lists) {
    for (const para of paras) {
      const sent = para.sents.find((item) => item.sid === sid)
      if (sent) {
        return { para, sent }
      }
    }
  }
  return null
}

export function findPara(lists: readonly (readonly Para[])[], pid: string): Para | null {
  for (const paras of lists) {
    const para = paras.find((item) => item.pid === pid)
    if (para) {
      return para
    }
  }
  return null
}

export function pickHardWord(forms: readonly { word: string; lemma: string }[], looks: Map<string, number>): string | null {
  const seen = forms.filter((form) => (looks.get(form.lemma) ?? 0) > 0)
  const ranked = seen.toSorted((left, right) => (looks.get(right.lemma) ?? 0) - (looks.get(left.lemma) ?? 0))
  if (ranked[0]) {
    return ranked[0].word
  }
  const plain = forms.filter((form) => form.word.length >= MIN_HARD_LEN && !STOP_WORDS.has(form.lemma))
  const longest = plain.toSorted((left, right) => right.word.length - left.word.length)
  return longest[0]?.word ?? null
}
