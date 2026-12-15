import type { CardList, CardPeek, CardQuery, Para } from '@easy-rss/shared'
import { rawParas, readClean } from '@/domains/ai/application/text'
import { boardArtIds, boardCardIds } from '@/domains/boards/application/arts'
import { getCard, listCards } from '@/domains/cards/application/cards'
import { articleCards, feedArticleIds, getArticle } from '@/domains/feeds/application/articles'
import { boardIdOf } from '@/flows/boards'

interface DeckScope {
  ids: string[]
  arts: string[]
}

const DUE_FLAG = '1'
const CARD_LIMIT = 200

// 按卡组复习：学习集 = 画板节点转成的卡 + 学习集文章制出的卡；订阅源 = 该源文章制出的卡
export function deckCards(query: CardQuery, now: number): CardList {
  const limit = query.limit ? Number(query.limit) : CARD_LIMIT
  return listCards({ due: query.due === DUE_FLAG, limit, now, scope: _scopeOf(query, now) })
}

// 原句前后各一段（跳过空段）；文章已不在库里时只回原句与卡片上记的来源
export function cardPeek(id: string, now: number): CardPeek {
  const card = getCard(id, now)
  const base: CardPeek = {
    before: '',
    sentence: card.text,
    after: '',
    title: card.title,
    feedTitle: card.feedTitle,
    color: card.color,
  }
  if (!card.articleId || articleCards([card.articleId]).length === 0) {
    return base
  }
  const full = getArticle(card.articleId)
  const hit = _locate([readClean(card.articleId, full.html).paras, rawParas(full.html)], card.pid, card.sid)
  return {
    ...base,
    before: hit ? _nearText(hit.paras.slice(0, hit.at).toReversed()) : '',
    after: hit ? _nearText(hit.paras.slice(hit.at + 1)) : '',
    title: full.article.title,
    feedTitle: full.article.feedTitle,
    color: full.article.color,
  }
}

function _scopeOf(query: CardQuery, now: number): DeckScope | null {
  if (query.boardId) {
    const boardId = boardIdOf(query.boardId, now)
    return { ids: boardCardIds(boardId), arts: boardArtIds(boardId) }
  }
  return query.feedId ? { ids: [], arts: feedArticleIds(query.feedId) } : null
}

function _locate(lists: Para[][], pid: string | null, sid: string | null): { paras: Para[]; at: number } | null {
  for (const paras of lists) {
    const at = paras.findIndex((para) => para.pid === pid || para.sents.some((sent) => sent.sid === sid))
    if (at >= 0) {
      return { paras, at }
    }
  }
  return null
}

function _nearText(paras: Para[]): string {
  return paras.find((para) => para.text.trim())?.text ?? ''
}
