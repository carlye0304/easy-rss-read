const NAMED_ENTITIES: Readonly<Record<string, string>> = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  middot: '·',
  bull: '•',
  times: '×',
  rarr: '→',
  larr: '←',
  harr: '↔',
  ge: '≥',
  le: '≤',
  ne: '≠',
  plusmn: '±',
  deg: '°',
})

const ENTITY_RE = /&(#x[\da-f]+|#\d+|[a-z]+);/gi
const TAG_RE = /<[^>]*>/g
const BLOCK_END_RE = /<\/(p|div|h[1-6]|li|blockquote|pre|tr|section|article)>|<br\s*\/?>/gi
const SCRIPT_RE = /<(script|style|noscript|template)[\s\S]*?<\/\1>/gi
const COMMENT_RE = /<!--[\s\S]*?-->/g
const CDATA_RE = /<!\[CDATA\[([\s\S]*?)\]\]>/g
const SPACE_RE = /\s+/g
const HEX_PREFIX = '#x'
const DEC_PREFIX = '#'
const HEX_RADIX = 16
const DEC_RADIX = 10
const MAX_CODE_POINT = 0x10_ff_ff
const DECODE_PASSES = 3
const AMP_MARK = '&'
const SPACE = ' '
const NEWLINE = '\n'

export function decodeOnce(text: string): string {
  return text.replace(ENTITY_RE, (whole: string, body: string) => _decodeOne(whole, body))
}

export function decodeEntities(text: string): string {
  let current = text
  for (let pass = 0; pass < DECODE_PASSES; pass += 1) {
    if (!current.includes(AMP_MARK)) {
      return current
    }
    const next = decodeOnce(current)
    if (next === current) {
      return current
    }
    current = next
  }
  return current
}

export function unwrapCdata(text: string): string {
  return text.replace(CDATA_RE, (_whole: string, inner: string) => inner)
}

export function stripTags(html: string): string {
  const text = html
    .replace(COMMENT_RE, '')
    .replace(SCRIPT_RE, '')
    .replace(BLOCK_END_RE, NEWLINE)
    .replace(TAG_RE, SPACE)
  return decodeEntities(text)
}

export function squash(text: string): string {
  return text.replace(SPACE_RE, SPACE).trim()
}

function _decodeOne(whole: string, body: string): string {
  const lower = body.toLowerCase()
  if (lower.startsWith(HEX_PREFIX)) {
    return _fromCode(Number.parseInt(lower.slice(HEX_PREFIX.length), HEX_RADIX), whole)
  }
  if (lower.startsWith(DEC_PREFIX)) {
    return _fromCode(Number.parseInt(lower.slice(DEC_PREFIX.length), DEC_RADIX), whole)
  }
  return NAMED_ENTITIES[lower] ?? whole
}

function _fromCode(code: number, whole: string): string {
  if (!Number.isFinite(code) || code <= 0 || code > MAX_CODE_POINT) {
    return whole
  }
  return String.fromCodePoint(code)
}
