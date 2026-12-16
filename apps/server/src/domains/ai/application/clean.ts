import { AI_ENGINE, PARA_KIND } from '@easy-rss/shared'
import type { CleanOut, Para } from '@easy-rss/shared'
import { splitBlocks } from '@/domains/ai/domain/html-blocks'
import { assignPids, localParas, toPara } from '@/domains/ai/domain/paragraphs'
import type { Piece } from '@/domains/ai/domain/paragraphs'
import { readCleanHit, saveClean } from '@/domains/ai/infrastructure/clean-store'
import type { CleanHit } from '@/domains/ai/infrastructure/clean-store'
import { llmPick, llmReady } from '@/gateway/llm'
import type { LlmKeep } from '@/gateway/llm'
import { hashText } from '@/util/hash'

export interface CleanInput {
  articleId: string
  html: string
  force?: boolean
}

const LLM_MAX_BLOCKS = 400
const PREVIEW_MAX = 240
const IMAGE_MARK = '[image]'

// 有 LLM 缓存（或没配 LLM 时有本地缓存）直接返回；否则尝试 LLM，失败退回本地清洗，并写入缓存
export async function cleanArticle(input: CleanInput): Promise<CleanOut> {
  const key = hashText(input.html)
  const ready = llmReady()
  const hit = input.force ? null : readCleanHit(input.articleId, key)
  if (hit && (hit.engine === AI_ENGINE.LLM || !ready)) {
    return { articleId: input.articleId, ...hit }
  }
  const pieces = assignPids(splitBlocks(input.html))
  const picked = ready ? await _llmParas(pieces) : null
  const result: CleanHit = picked
    ? { paras: picked, engine: AI_ENGINE.LLM }
    : { paras: localParas(pieces), engine: AI_ENGINE.LOCAL }
  saveClean({ articleId: input.articleId, key, hit: result, now: Date.now() })
  return { articleId: input.articleId, ...result }
}

async function _llmParas(pieces: Piece[]): Promise<Para[] | null> {
  const head = pieces.slice(0, LLM_MAX_BLOCKS)
  const keep = await llmPick(
    head.map((piece, index) => ({ index, kind: piece.block.kind, text: _preview(piece) })),
  )
  if (!keep) {
    return null
  }
  const paras = _applyKeep(head, keep)
  if (paras.length === 0) {
    return null
  }
  const tail = pieces.slice(LLM_MAX_BLOCKS).filter((piece) => !piece.block.noisy)
  return [...paras, ...tail.map((piece) => toPara(piece, piece.block.kind))]
}

function _applyKeep(pieces: Piece[], keep: LlmKeep[]): Para[] {
  const used = new Set<number>()
  const paras: Para[] = []
  for (const item of [...keep].sort((left, right) => left.index - right.index)) {
    const piece = pieces[item.index]
    if (!piece || used.has(item.index)) {
      continue
    }
    used.add(item.index)
    paras.push(toPara(piece, _fixKind(piece, item)))
  }
  return paras
}

// 图片块的类型不允许改；文本块也不允许被标成图片
function _fixKind(piece: Piece, item: LlmKeep): Para['kind'] {
  const isImage = piece.block.kind === PARA_KIND.IMAGE
  if (isImage || item.kind === PARA_KIND.IMAGE) {
    return piece.block.kind
  }
  return item.kind
}

function _preview(piece: Piece): string {
  const { block } = piece
  if (block.kind === PARA_KIND.IMAGE) {
    return `${IMAGE_MARK} ${block.text}`
  }
  return block.text.slice(0, PREVIEW_MAX)
}
