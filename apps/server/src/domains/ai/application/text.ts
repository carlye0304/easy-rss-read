import { AI_ENGINE, PARA_KIND } from '@easy-rss/shared'
import type { AiEngine, Para, ParaKind } from '@easy-rss/shared'
import { splitBlocks } from '@/domains/ai/domain/html-blocks'
import { formsOf, lemmatize } from '@/domains/ai/domain/lemma'
import type { WordForm } from '@/domains/ai/domain/lemma'
import { assignPids, localParas, plainParas } from '@/domains/ai/domain/paragraphs'
import { readCleanHit } from '@/domains/ai/infrastructure/clean-store'
import { recentLooked, selectLooks } from '@/domains/ai/infrastructure/word-store'
import { hashText } from '@/util/hash'

export interface CleanView {
  paras: Para[]
  engine: AiEngine
}

const NO_WORDS = new Set<ParaKind>([PARA_KIND.CODE, PARA_KIND.IMAGE])

// 原版段落：只剥 script/style，不去噪；pid 与清洗版用同一套规则
export function rawParas(html: string): Para[] {
  return plainParas(assignPids(splitBlocks(html)))
}

// 同步读取清洗结果：命中缓存直接用，否则即时本地清洗（不联网）
export function readClean(articleId: string, html: string): CleanView {
  const hit = readCleanHit(articleId, hashText(html))
  if (hit) {
    return hit
  }
  return { paras: localParas(assignPids(splitBlocks(html))), engine: AI_ENGINE.LOCAL }
}

export function wordForms(paras: readonly Para[]): WordForm[] {
  const texts = paras
    .filter((para) => !NO_WORDS.has(para.kind))
    .flatMap((para) => (para.sents.length > 0 ? para.sents.map((sent) => sent.text) : [para.text]))
  return formsOf(texts)
}

export function readLooks(lemmas: readonly string[]): Map<string, number> {
  return selectLooks([...new Set(lemmas)])
}

export function recentWords(limit: number): string[] {
  return recentLooked(limit)
}

export function lemmaOf(word: string): string {
  return lemmatize(word.trim())
}
