import { isLexWord } from './lexicon'
import { ADJECTIVES, BASE_WORDS, E_VERBS, IRREGULAR } from './word-forms'

export interface WordForm {
  word: string
  lemma: string
}

interface RuleHit {
  options: string[]
  guess: string | null
}

const MIN_LEN = 3
const MIN_STEM = 2
const SUFFIX_IES = 'ies'
const SUFFIX_IED = 'ied'
const SUFFIX_ING = 'ing'
const SUFFIX_ED = 'ed'
const SUFFIX_ES = 'es'
const SUFFIX_S = 's'
const SUFFIX_ER = 'er'
const SUFFIX_EST = 'est'
const SUFFIX_EED = 'eed'
const LETTER_E = 'e'
const LETTER_Y = 'y'
const LETTER_I = 'i'
const APOSTROPHE = "'"

const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g
const CURLY_QUOTE_RE = /’/g
const POSSESSIVE_RE = /'s?$/
const VOWEL_RE = /[aeiouy]/
const DOUBLE_END_RE = /([^aeilsouyz])\1$/
const DOUBLED_RE = /(.)\1$/
const E_TAIL_RE = /(?:v|c|iz|ys|[^aeiou]ut|[^aeiou]at|rg|[bptgkd]l|[^aeiou]ur|[^aeiou]ir)$/
const SHORT_CVC_RE = /(?:^|[^aeiou])[aeiou][^aeiouwxy]$/
const SHORT_CVC_MAX = 4
const ES_STEM_RE = /(?:ss|x|z|ch|sh|o)$/
const NO_PLURAL_RE = /(?:ss|us|is|ous)$/

const SPACE_RE = /\s+/g
const SPACE = ' '

export function lemmatize(word: string): string {
  const lower = word.toLowerCase().replace(CURLY_QUOTE_RE, APOSTROPHE).replace(POSSESSIVE_RE, '')
  if (SPACE_RE.test(lower)) {
    return lower.replace(SPACE_RE, SPACE).trim()
  }
  const irregular = IRREGULAR.get(lower)
  if (irregular) {
    return irregular
  }
  if (lower.length < MIN_LEN || _isKnown(lower)) {
    return lower
  }
  const hits = [_ies(lower), _ing(lower), _ed(lower), _es(lower), _plural(lower), _degree(lower)].filter(
    (hit): hit is RuleHit => hit !== null,
  )
  const known = hits.flatMap((hit) => hit.options).find((option) => _isKnown(option))
  return known ?? hits.find((hit) => hit.guess)?.guess ?? lower
}

export function formsOf(texts: string[]): WordForm[] {
  const seen = new Map<string, string>()
  for (const text of texts) {
    for (const match of text.matchAll(WORD_RE)) {
      const word = match[0].toLowerCase()
      if (word.length >= MIN_STEM && !seen.has(word)) {
        seen.set(word, lemmatize(word))
      }
    }
  }
  return [...seen].map(([word, lemma]) => ({ word, lemma }))
}

function _isKnown(word: string): boolean {
  return BASE_WORDS.has(word) || E_VERBS.has(word) || ADJECTIVES.has(word) || isLexWord(word)
}

function _ies(word: string): RuleHit | null {
  if (!(word.endsWith(SUFFIX_IES) || word.endsWith(SUFFIX_IED)) || word.length <= MIN_LEN + 1) {
    return null
  }
  const stem = word.slice(0, -SUFFIX_IES.length)
  return { options: [`${stem}${LETTER_Y}`, `${stem}${LETTER_I}${LETTER_E}`], guess: `${stem}${LETTER_Y}` }
}

function _ing(word: string): RuleHit | null {
  return _verbForm(word, SUFFIX_ING)
}

function _ed(word: string): RuleHit | null {
  const hit = _verbForm(word, SUFFIX_ED)
  if (hit && word.endsWith(SUFFIX_EED)) {
    return { options: hit.options, guess: null }
  }
  return hit
}

function _verbForm(word: string, suffix: string): RuleHit | null {
  if (!word.endsWith(suffix)) {
    return null
  }
  const stem = word.slice(0, -suffix.length)
  if (stem.length < MIN_STEM || !VOWEL_RE.test(stem)) {
    return null
  }
  const single = stem.slice(0, -1)
  const options = [`${stem}${LETTER_E}`, stem]
  if (DOUBLED_RE.test(stem)) {
    options.push(single)
  }
  return { options, guess: _guessStem(stem, single) }
}

function _guessStem(stem: string, single: string): string {
  if (DOUBLE_END_RE.test(stem)) {
    return single
  }
  if (E_TAIL_RE.test(stem) || (stem.length <= SHORT_CVC_MAX && SHORT_CVC_RE.test(stem))) {
    return `${stem}${LETTER_E}`
  }
  return stem
}

function _es(word: string): RuleHit | null {
  if (!word.endsWith(SUFFIX_ES)) {
    return null
  }
  const stem = word.slice(0, -SUFFIX_ES.length)
  return ES_STEM_RE.test(stem) ? { options: [stem], guess: stem } : null
}

function _plural(word: string): RuleHit | null {
  if (!word.endsWith(SUFFIX_S) || NO_PLURAL_RE.test(word) || word.length <= MIN_LEN) {
    return null
  }
  const stem = word.slice(0, -SUFFIX_S.length)
  return { options: [stem], guess: stem }
}

// -er/-est 只认形容词表，避免把 computer、researcher 之类的名词错误还原
function _degree(word: string): RuleHit | null {
  const suffix = [SUFFIX_EST, SUFFIX_ER].find((end) => word.endsWith(end))
  if (!suffix) {
    return null
  }
  const stem = word.slice(0, -suffix.length)
  const options = [stem, `${stem}${LETTER_E}`, stem.slice(0, -1), `${stem.slice(0, -1)}${LETTER_Y}`]
  const adj = options.find((option) => ADJECTIVES.has(option))
  return adj ? { options: [adj], guess: adj } : null
}
