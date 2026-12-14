import { PARA_KIND } from '@easy-rss/shared'
import type { ParaKind } from '@easy-rss/shared'
import { decodeEntities, squash } from '@/util/html'
import { NOISE_LIMIT, isJunkText, isNoiseAttr, isNoiseTag, isPixel } from './noise'
import type { Attrs } from './noise'

export interface Block {
  kind: ParaKind
  text: string
  src: string
  noisy: boolean
}

const FRAME_MODE = Object.freeze({
  PLAIN: 'plain',
  NOISE: 'noise',
  MARKED: 'marked',
} as const)

type FrameMode = (typeof FRAME_MODE)[keyof typeof FRAME_MODE]

interface Frame {
  tag: string
  mode: FrameMode
  mark: number
}

interface Walk {
  blocks: Block[]
  stack: Frame[]
  buf: string
  noise: number
  pre: number
  code: number
  tight: number
  loose: number
}

const PRE_TAG = 'pre'
const CODE_TAG = 'code'
const BR_TAG = 'br'
const IMG_TAG = 'img'
const NEWLINE = '\n'
const SPACE = ' '
const SELF_CLOSE = '/'
const LT = '<'
const DATA_PREFIX = 'data:'
const LAZY_SRC = 'data-src'
const LAZY_ORIGINAL = 'data-original'

const DROP_RE = /<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi
const COMMENT_RE = /<!--[\s\S]*?-->|<!\[CDATA\[|\]\]>|<![^>]*>|<\?[^>]*>/g
const TOKEN_RE = /<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)|</gi
const ATTR_RE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
const SPACE_RE = /\s+/g
const WORD_SPLIT_RE = /\s+/
const BLANK_LINE_RE = /\n\s*\n/
const EDGE_LINES_RE = /^\s*\n|\n\s*$/g

const BLOCK_TAGS = new Set(
  `p div section article main header h1 h2 h3 h4 h5 h6 li ul ol dl dt dd blockquote pre
  table thead tbody tr td th figure figcaption hr center details summary nav footer aside form`.split(WORD_SPLIT_RE),
)

const VOID_TAGS = new Set('br hr img input meta link source wbr col area base track param'.split(WORD_SPLIT_RE))

const KIND_BY_TAG: ReadonlyMap<string, ParaKind> = new Map([
  ['h1', PARA_KIND.TITLE],
  ['h2', PARA_KIND.TITLE],
  ['h3', PARA_KIND.SUBTITLE],
  ['h4', PARA_KIND.SUBTITLE],
  ['h5', PARA_KIND.SUBTITLE],
  ['h6', PARA_KIND.SUBTITLE],
  ['pre', PARA_KIND.CODE],
  ['li', PARA_KIND.ITEM],
  ['dt', PARA_KIND.ITEM],
  ['dd', PARA_KIND.ITEM],
  ['blockquote', PARA_KIND.QUOTE],
])

// 把文章 HTML 切成块；去噪只打 noisy 标记不删除，原版和清洗版共用同一份块列表
export function splitBlocks(html: string): Block[] {
  const walk = _newWalk()
  const source = html.replace(DROP_RE, SPACE).replace(COMMENT_RE, SPACE)
  for (const match of source.matchAll(TOKEN_RE)) {
    _step(walk, match)
  }
  _flush(walk)
  for (const frame of walk.stack.reverse()) {
    _leave(walk, frame)
  }
  return walk.blocks
}

function _newWalk(): Walk {
  return {
    blocks: [],
    stack: [],
    buf: '',
    noise: 0,
    pre: 0,
    code: 0,
    tight: 0,
    loose: 0,
  }
}

function _step(walk: Walk, match: RegExpMatchArray): void {
  const [, slash, tag, rest, text] = match
  if (text !== undefined) {
    _addText(walk, text)
    return
  }
  if (tag === undefined) {
    _addText(walk, LT)
    return
  }
  const name = tag.toLowerCase()
  if (slash) {
    _close(walk, name)
    return
  }
  _open(walk, name, rest ?? '')
}

function _open(walk: Walk, name: string, rest: string): void {
  if (name === BR_TAG) {
    walk.buf += NEWLINE
    return
  }
  const attrs = _readAttrs(rest)
  if (name === IMG_TAG) {
    _addImage(walk, attrs)
    return
  }
  if (_isBoundary(walk, name)) {
    _flush(walk)
  }
  if (VOID_TAGS.has(name) || rest.trim().endsWith(SELF_CLOSE)) {
    return
  }
  const frame = _frameOf(walk, name, attrs)
  walk.stack.push(frame)
  _enter(walk, frame)
}

function _close(walk: Walk, name: string): void {
  if (_isBoundary(walk, name)) {
    _flush(walk)
  }
  const at = walk.stack.map((frame) => frame.tag).lastIndexOf(name)
  if (at < 0) {
    return
  }
  for (const frame of walk.stack.splice(at).reverse()) {
    _leave(walk, frame)
  }
}

function _isBoundary(walk: Walk, name: string): boolean {
  return BLOCK_TAGS.has(name) && (walk.pre === 0 || name === PRE_TAG)
}

function _frameOf(walk: Walk, tag: string, attrs: Attrs): Frame {
  if (isNoiseTag(tag)) {
    return { tag, mode: FRAME_MODE.NOISE, mark: walk.blocks.length }
  }
  if (walk.pre === 0 && isNoiseAttr(attrs)) {
    return { tag, mode: FRAME_MODE.MARKED, mark: walk.blocks.length }
  }
  return { tag, mode: FRAME_MODE.PLAIN, mark: walk.blocks.length }
}

function _enter(walk: Walk, frame: Frame): void {
  walk.noise += frame.mode === FRAME_MODE.NOISE ? 1 : 0
  walk.pre += frame.tag === PRE_TAG ? 1 : 0
  walk.code += frame.tag === CODE_TAG ? 1 : 0
}

function _leave(walk: Walk, frame: Frame): void {
  walk.noise -= frame.mode === FRAME_MODE.NOISE ? 1 : 0
  walk.pre -= frame.tag === PRE_TAG ? 1 : 0
  walk.code -= frame.tag === CODE_TAG ? 1 : 0
  if (frame.mode === FRAME_MODE.MARKED) {
    _markSmall(walk.blocks.slice(frame.mark))
  }
}

function _markSmall(blocks: Block[]): void {
  const size = blocks.reduce((sum, block) => sum + block.text.length, 0)
  if (size > NOISE_LIMIT) {
    return
  }
  for (const block of blocks) {
    block.noisy = true
  }
}

function _addText(walk: Walk, raw: string): void {
  const text = decodeEntities(raw)
  if (walk.pre > 0) {
    walk.buf += text
    walk.tight += text.trim().length
    return
  }
  const flat = text.replace(SPACE_RE, SPACE)
  walk.buf += flat
  const size = flat.trim().length
  walk.tight += walk.code > 0 ? size : 0
  walk.loose += walk.code > 0 ? 0 : size
}

function _addImage(walk: Walk, attrs: Attrs): void {
  const src = _imageSrc(attrs)
  if (!src || walk.pre > 0) {
    return
  }
  _flush(walk)
  walk.blocks.push({
    kind: PARA_KIND.IMAGE,
    text: squash(attrs.alt ?? ''),
    src,
    noisy: walk.noise > 0 || isPixel(attrs),
  })
}

function _imageSrc(attrs: Attrs): string {
  const src = attrs.src ?? ''
  const lazy = attrs[LAZY_SRC] ?? attrs[LAZY_ORIGINAL] ?? ''
  if (lazy && (!src || src.startsWith(DATA_PREFIX))) {
    return lazy
  }
  return src
}

function _flush(walk: Walk): void {
  const raw = walk.buf
  const kind = _kindOf(walk)
  const codeLike = kind === PARA_KIND.CODE || (kind === PARA_KIND.TEXT && walk.tight > 0 && walk.loose === 0)
  walk.buf = ''
  walk.tight = 0
  walk.loose = 0
  if (codeLike) {
    _push(walk, PARA_KIND.CODE, raw.replace(EDGE_LINES_RE, '').trimEnd())
    return
  }
  for (const piece of raw.split(BLANK_LINE_RE)) {
    _push(walk, kind, squash(piece))
  }
}

function _push(walk: Walk, kind: ParaKind, text: string): void {
  if (!text.trim()) {
    return
  }
  walk.blocks.push({
    kind,
    text,
    src: '',
    noisy: walk.noise > 0 || isJunkText(text),
  })
}

function _kindOf(walk: Walk): ParaKind {
  for (let index = walk.stack.length - 1; index >= 0; index -= 1) {
    const kind = KIND_BY_TAG.get(walk.stack[index]?.tag ?? '')
    if (kind) {
      return kind
    }
  }
  return PARA_KIND.TEXT
}

function _readAttrs(rest: string): Attrs {
  const entries = [...rest.matchAll(ATTR_RE)].map((match) => {
    const [, key = '', quoted, single, bare] = match
    return [key.toLowerCase(), decodeEntities(quoted ?? single ?? bare ?? '')] as const
  })
  return Object.fromEntries(entries)
}
