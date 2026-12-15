import { NODE_KIND } from '@easy-rss/shared'
import type { Anchor, Board, MapNode } from '@easy-rss/shared'

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Size {
  readonly w: number
  readonly h: number
}

export interface NodeBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface CardText {
  readonly title: string
  readonly copy: string
  readonly subline: string
}

export interface OriginDot {
  readonly key: string
  readonly anchor: Anchor
  readonly color: string
  readonly label: string
}

export const TAG_TONE = Object.freeze({
  YELLOW: 'yellow',
  GREEN: 'green',
  BLUE: 'blue',
  PINK: 'pink',
  PURPLE: 'purple',
} as const)

export type TagTone = (typeof TAG_TONE)[keyof typeof TAG_TONE]

export const BATCH_TAGS: readonly TagTone[] = Object.freeze([
  TAG_TONE.YELLOW,
  TAG_TONE.GREEN,
  TAG_TONE.BLUE,
  TAG_TONE.PINK,
])

export const EDITOR_TAGS: readonly TagTone[] = Object.freeze([
  TAG_TONE.YELLOW,
  TAG_TONE.GREEN,
  TAG_TONE.BLUE,
  TAG_TONE.PINK,
  TAG_TONE.PURPLE,
])

export const TAG_NAME: Readonly<Record<TagTone, string>> = Object.freeze({
  [TAG_TONE.YELLOW]: 'Amber',
  [TAG_TONE.GREEN]: 'Jade',
  [TAG_TONE.BLUE]: 'Blue',
  [TAG_TONE.PINK]: 'Coral',
  [TAG_TONE.PURPLE]: 'Violet',
})

const TONE_MAP: ReadonlyMap<string, TagTone> = new Map([
  ['0', TAG_TONE.YELLOW],
  ['tag-0', TAG_TONE.YELLOW],
  ['yellow', TAG_TONE.YELLOW],
  ['1', TAG_TONE.GREEN],
  ['tag-1', TAG_TONE.GREEN],
  ['green', TAG_TONE.GREEN],
  ['2', TAG_TONE.BLUE],
  ['tag-2', TAG_TONE.BLUE],
  ['blue', TAG_TONE.BLUE],
  ['3', TAG_TONE.PINK],
  ['tag-3', TAG_TONE.PINK],
  ['pink', TAG_TONE.PINK],
  ['orange', TAG_TONE.PINK],
  ['coral', TAG_TONE.PINK],
  ['4', TAG_TONE.PURPLE],
  ['tag-4', TAG_TONE.PURPLE],
  ['purple', TAG_TONE.PURPLE],
])

const CSS_MAP: Readonly<Record<TagTone, string>> = Object.freeze({
  [TAG_TONE.YELLOW]: 'var(--tag-0)',
  [TAG_TONE.GREEN]: 'var(--tag-1)',
  [TAG_TONE.BLUE]: 'var(--tag-2)',
  [TAG_TONE.PINK]: 'var(--tag-3)',
  [TAG_TONE.PURPLE]: 'var(--tag-4)',
})

const DEFAULT_ORIGIN = 'var(--accent)'
const LEAD_WORDS = 4
const SEP = ' · '
const SPACE = ' '
const MAIN_KEY = '0'
const HASH_PREFIX = '#'
const VAR_PREFIX = 'var('

export function boardLabel(board: Board, boards: readonly Board[]): string {
  const clean = board.name.trim()
  if (clean) {
    return clean
  }
  const idx = boards.findIndex((item) => item.id === board.id)
  return String(idx >= 0 ? idx + 1 : 1)
}

export function resolveTone(raw: string): TagTone {
  return TONE_MAP.get(raw.trim().toLowerCase()) ?? TAG_TONE.YELLOW
}

export function tagVar(tagColor: string, fallback = ''): string {
  const clean = tagColor.trim()
  const mapped = TONE_MAP.get(clean.toLowerCase())
  if (mapped) {
    return CSS_MAP[mapped]
  }
  if (_isRawColor(clean)) {
    return clean
  }
  const alt = fallback.trim()
  const altMapped = TONE_MAP.get(alt.toLowerCase())
  if (altMapped) {
    return CSS_MAP[altMapped]
  }
  if (_isRawColor(alt)) {
    return alt
  }
  return CSS_MAP[TAG_TONE.YELLOW]
}

export function cardView(node: MapNode): CardText {
  const head = node.cardTitle.trim()
  const body = node.text.trim()
  const note = node.note.trim()
  if (head) {
    const copy = body !== head ? body : ''
    return { title: head, copy, subline: note || copy }
  }
  if (node.kind === NODE_KIND.TOPIC || node.isFrame) {
    return _topicCard(body, node.title, note)
  }
  return _excerptCard(body, node.title, note)
}

export function nodeOrigins(node: MapNode): readonly OriginDot[] {
  const items: OriginDot[] = []
  if (node.anchor) {
    items.push({
      key: MAIN_KEY,
      anchor: node.anchor,
      color: node.color.trim() || DEFAULT_ORIGIN,
      label: _originLabel(node.title, node.text || node.cardTitle),
    })
  }
  for (const [idx, extra] of node.extras.entries()) {
    if (extra.anchor) {
      items.push({
        key: String(idx + 1),
        anchor: extra.anchor,
        color: extra.color.trim() || node.color.trim() || DEFAULT_ORIGIN,
        label: _originLabel(extra.title, extra.text),
      })
    }
  }
  return items
}

function _topicCard(body: string, fallback: string, note: string): CardText {
  return { title: body || fallback.trim(), copy: '', subline: note }
}

function _excerptCard(body: string, fallback: string, note: string): CardText {
  const title = _leadWords(body) || fallback.trim()
  return { title, copy: body, subline: note || body }
}

function _isRawColor(val: string): boolean {
  return val.startsWith(HASH_PREFIX) || val.startsWith(VAR_PREFIX)
}

function _leadWords(text: string): string {
  if (!text) {
    return ''
  }
  const parts = text.split(/\s+/).filter(Boolean)
  return parts.slice(0, LEAD_WORDS).join(SPACE)
}

function _originLabel(title: string, text: string): string {
  const cleanTitle = title.trim()
  const cleanText = text.trim()
  if (cleanTitle && cleanText) {
    return `${cleanTitle}${SEP}${cleanText}`
  }
  return cleanTitle || cleanText
}
