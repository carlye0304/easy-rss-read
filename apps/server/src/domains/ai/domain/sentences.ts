const BOUNDARY_RE = /[.!?…]+["'”’)\]]*(?=\s|$)|[。！？]+[”’」』）)]*/g
const TAIL_TOKEN_RE = /(\S+)$/
const OPEN_MARKS_RE = /^[("'“‘[]+/
const INITIAL_RE = /^[a-z]\.$/i
const ACRONYM_RE = /^(?:[a-z]\.){2,}$/i
const LOWER_RE = /^[a-z]/
const UPPER_RE = /^[A-Z]/
const NUMBER_START_RE = /^[\d(]/
const CJK_STOP_RE = /^[。！？]/
const ONLY_MARKS_RE = /^[\s"'”’)\]」』）]*$/
const DOT = '.'

const ABBREVS = new Set([
  'e.g.',
  'i.e.',
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'sr.',
  'jr.',
  'st.',
  'mt.',
  'vs.',
  'cf.',
  'ca.',
  'al.',
  'approx.',
  'u.s.',
  'u.k.',
  'u.n.',
  'e.u.',
  'ph.d.',
  'inc.',
  'ltd.',
  'co.',
  'corp.',
  'dept.',
  'univ.',
  'gen.',
  'gov.',
  'rep.',
  'sen.',
  'jan.',
  'feb.',
  'mar.',
  'apr.',
  'jun.',
  'jul.',
  'aug.',
  'sep.',
  'sept.',
  'oct.',
  'nov.',
  'dec.',
  'viz.',
  'ibid.',
  'resp.',
  'est.',
])

// 这些缩写后面跟数字时不断句（Fig. 3 / No. 5），否则按普通句号处理
const NUM_ABBREVS = new Set(['no.', 'nos.', 'fig.', 'figs.', 'eq.', 'eqs.', 'vol.', 'pp.', 'p.', 'sec.', 'ch.', 'ref.', 'refs.'])

// 这些缩写既可能在句中也可能在句末：后面是大写开头才断句
const SOFT_ABBREVS = new Set(['etc.', 'a.m.', 'p.m.'])

export function splitSents(text: string): string[] {
  const parts: string[] = []
  let start = 0
  for (const match of text.matchAll(BOUNDARY_RE)) {
    const end = match.index + match[0].length
    if (_isBreak(text, match[0], match.index)) {
      parts.push(text.slice(start, end))
      start = end
    }
  }
  parts.push(text.slice(start))
  return _tidy(parts)
}

function _isBreak(text: string, mark: string, at: number): boolean {
  if (CJK_STOP_RE.test(mark)) {
    return true
  }
  const next = text.slice(at + mark.length).trimStart()
  if (LOWER_RE.test(next)) {
    return false
  }
  if (mark !== DOT) {
    return true
  }
  const token = (TAIL_TOKEN_RE.exec(text.slice(0, at + 1))?.[1] ?? '').replace(OPEN_MARKS_RE, '').toLowerCase()
  return _breaksAfter(token, next)
}

function _breaksAfter(token: string, next: string): boolean {
  if (NUM_ABBREVS.has(token)) {
    return !NUMBER_START_RE.test(next)
  }
  if (SOFT_ABBREVS.has(token)) {
    return UPPER_RE.test(next)
  }
  return !ABBREVS.has(token) && !INITIAL_RE.test(token) && !ACRONYM_RE.test(token)
}

function _tidy(parts: string[]): string[] {
  const out: string[] = []
  for (const part of parts) {
    const text = part.trim()
    if (!text) {
      continue
    }
    if (ONLY_MARKS_RE.test(text) && out.length > 0) {
      out[out.length - 1] = `${out[out.length - 1] ?? ''}${text}`
      continue
    }
    out.push(text)
  }
  return out
}
