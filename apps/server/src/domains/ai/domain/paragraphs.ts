import { PARA_KIND } from '@easy-rss/shared'
import type { Para, ParaKind } from '@easy-rss/shared'
import { hashText } from '@/util/hash'
import { squash } from '@/util/html'
import type { Block } from './html-blocks'
import { splitSents } from './sentences'

export interface Piece {
  pid: string
  block: Block
}

const PID_PREFIX = 'p'
const NO_SENTS = new Set<ParaKind>([PARA_KIND.CODE, PARA_KIND.IMAGE])

// pid 只由段落规范文本决定；重复文本按出现顺序加 -2、-3 后缀，原版与清洗版共用同一份编号
export function assignPids(blocks: Block[]): Piece[] {
  const seen = new Map<string, number>()
  return blocks.map((block) => {
    const base = `${PID_PREFIX}${hashText(squash(block.text || block.src).toLowerCase())}`
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return { pid: count > 1 ? `${base}-${count}` : base, block }
  })
}

export function toPara(piece: Piece, kind: ParaKind): Para {
  const { pid, block } = piece
  if (kind === PARA_KIND.IMAGE) {
    return {
      pid,
      kind,
      text: block.text,
      sents: [],
      src: block.src,
    }
  }
  return {
    pid,
    kind,
    text: block.text,
    sents: NO_SENTS.has(kind) ? [] : _sentsOf(pid, block.text),
  }
}

// 本地清洗结果：去掉 noisy 块；若全被判为噪声（多半是标签没闭合），退回整篇原样
export function localParas(pieces: Piece[]): Para[] {
  const kept = pieces.filter((piece) => !piece.block.noisy)
  const chosen = kept.length > 0 ? kept : pieces
  return chosen.map((piece) => toPara(piece, piece.block.kind))
}

export function plainParas(pieces: Piece[]): Para[] {
  return pieces.map((piece) => toPara(piece, piece.block.kind))
}

function _sentsOf(pid: string, text: string): Para['sents'] {
  const sents = splitSents(text)
  const list = sents.length > 0 ? sents : [text]
  return list.map((sent, index) => ({ sid: `${pid}-s${index}`, text: sent }))
}
