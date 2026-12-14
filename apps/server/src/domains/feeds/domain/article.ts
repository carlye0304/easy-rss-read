import { hashText } from '@/util/hash'

const SOURCE_COLORS = Object.freeze([
  '#E8590C',
  '#1C7ED6',
  '#2F9E44',
  '#AE3EC9',
  '#F08C00',
  '#0C8599',
  '#D6336C',
  '#5C7CFA',
  '#66A80F',
  '#868E96',
])
const RADIX = 36
const SUMMARY_LEN = 180
const WORDS_PER_MIN = 230
const ELLIPSIS = '…'
const SPACE = ' '
const WWW_PREFIX = 'www.'
const DEFAULT_FEED = 'FreshRSS'
const WORD_RE = /[\p{L}\p{N}'’-]+/gu

export function feedColor(feedId: string): string {
  const index = Number.parseInt(hashText(feedId), RADIX) % SOURCE_COLORS.length
  return SOURCE_COLORS[index] ?? SOURCE_COLORS[0] ?? ''
}

export function summaryOf(text: string): string {
  if (text.length <= SUMMARY_LEN) {
    return text
  }
  const cut = text.slice(0, SUMMARY_LEN)
  const lastSpace = cut.lastIndexOf(SPACE)
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}${ELLIPSIS}`
}

export function countWords(text: string): number {
  return text.match(WORD_RE)?.length ?? 0
}

export function readMinutes(words: number): number {
  return words > 0 ? Math.max(1, Math.ceil(words / WORDS_PER_MIN)) : 0
}

export function articleKey(remoteId: string, url: string): string {
  return remoteId || hashText(url)
}

export function fallbackFeed(feedTitle: string, author: string, url: string): string {
  if (feedTitle.trim()) {
    return feedTitle.trim()
  }
  if (author.trim()) {
    return author.trim()
  }
  return _urlHost(url) || DEFAULT_FEED
}

function _urlHost(rawUrl: string): string {
  if (!rawUrl) {
    return ''
  }
  try {
    const host = new URL(rawUrl).hostname.toLowerCase()
    return host.startsWith(WWW_PREFIX) ? host.slice(WWW_PREFIX.length) : host
  } catch {
    return ''
  }
}
