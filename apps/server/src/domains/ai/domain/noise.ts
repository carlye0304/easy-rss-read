import { squash } from '@/util/html'

export type Attrs = Readonly<Record<string, string>>

// 带属性噪声标记（share/related 等）的容器，正文超过这个长度就保留，避免误删整篇正文
export const NOISE_LIMIT = 1500

const PIXEL_MAX = 2
const JUNK_MAX = 80
const SPACE = ' '

const NOISE_TAGS = new Set([
  'nav',
  'footer',
  'aside',
  'form',
  'iframe',
  'button',
  'select',
  'textarea',
  'svg',
  'canvas',
  'video',
  'audio',
  'object',
  'embed',
  'dialog',
])

const NOISE_ROLES = new Set(['navigation', 'banner', 'contentinfo', 'complementary', 'dialog'])

const NOISE_ATTR_RE =
  /(?:^|[\s_-])(?:share|sharing|sharer|social|ad|ads|advert|advertisement|adsense|promo|promotion|newsletter|related|subscribe|subscription|sponsor|sponsored|banner|popup|cookie|comments?|signup|outbrain|taboola|disqus)(?:[\s_-]|$)/i

const PIXEL_SRC_RE = /pixel|feedburner|doubleclick|track|beacon|analytics|\/1x1|spacer\.gif/i

const JUNK_TEXT_RE =
  /^(?:share(?: this)?(?: article| post| story| on \w+)?|tweet|follow us.*|subscribe.*|sign up.*|advertisement|sponsored|related (?:articles?|posts?|stories|reading)|read more|continue reading.*|click here.*)[.!:]?$/i

export function isNoiseTag(tag: string): boolean {
  return NOISE_TAGS.has(tag)
}

export function isNoiseAttr(attrs: Attrs): boolean {
  if (NOISE_ROLES.has(attrs.role ?? '')) {
    return true
  }
  const marks = `${attrs.class ?? ''}${SPACE}${attrs.id ?? ''}`
  return NOISE_ATTR_RE.test(marks)
}

export function isPixel(attrs: Attrs): boolean {
  if (PIXEL_SRC_RE.test(attrs.src ?? '')) {
    return true
  }
  return _isTiny(attrs.width) || _isTiny(attrs.height)
}

export function isJunkText(text: string): boolean {
  const clean = squash(text)
  return clean.length <= JUNK_MAX && JUNK_TEXT_RE.test(clean)
}

function _isTiny(value: string | undefined): boolean {
  if (!value) {
    return false
  }
  const size = Number.parseFloat(value)
  return Number.isFinite(size) && size <= PIXEL_MAX
}
