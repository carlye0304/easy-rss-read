import type { Card, CardList, CardMark, CardStats, WordState } from '@easy-rss/shared'
import { dayRange, mustCard, newLeft, toCard } from '@/domains/cards/application/card-shape'
import { wordState } from '@/domains/cards/domain/scheduler'
import { findLemma, readCounts } from '@/domains/cards/infrastructure/card-counts'
import { readAll, readByArticle, readDue, readFresh } from '@/domains/cards/infrastructure/card-rows'
import type { CardScope } from '@/domains/cards/infrastructure/card-scope'
import { withTx } from '@/infra/db'

export interface CardFilter {
  due: boolean
  limit: number
  now: number
  scope?: CardScope | null
}

export interface WordCard {
  cardId: string
  state: WordState
  stability: number
}

export interface LemmaFind {
  lemma: string
  articleId?: string
  sid?: string
}

// due=true：今天的复习队列（到期卡按 dueAt 升序，后接当日剩余额度内的新卡）；否则按到期时间列出全部；
// 给了 scope 时只看该卡组，统计里的到期数 / 总数也按卡组算
export function listCards(query: CardFilter): CardList {
  return withTx((): CardList => {
    const scope = query.scope ?? null
    const stats = readStats(query.now, scope)
    const limit = Math.max(0, query.limit)
    if (!query.due) {
      return { ...stats, cards: readAll(limit, scope).map((body) => toCard(body, query.now)) }
    }
    const due = readDue(query.now, limit, scope)
    const fresh = readFresh(Math.min(newLeft(stats.newToday), limit - due.length), scope)
    return { ...stats, cards: [...due, ...fresh].map((body) => toCard(body, query.now)) }
  })
}

// dueCount = 今天队列长度（到期复习卡 + 当日剩余额度内的新卡）；doneToday/newToday 按服务器本地 0 点计
export function readStats(now: number, scope: CardScope | null = null): CardStats {
  const counts = readCounts(dayRange(now), scope)
  const freshLeft = Math.min(newLeft(counts.newToday), counts.freshTotal)
  return {
    dueCount: counts.dueReviews + freshLeft,
    doneToday: counts.doneToday,
    newToday: counts.newToday,
    total: counts.total,
    nextDueAt: counts.nextDueAt,
  }
}

export function getCard(id: string, now: number): Card {
  return toCard(mustCard(id), now)
}

export function cardMarks(articleId: string): CardMark[] {
  return readByArticle(articleId).flatMap((body) =>
    body.sid ? [{ sid: body.sid, cardId: body.id, lemmas: body.targets.map((item) => item.lemma) }] : [],
  )
}

// 词学习状态：所有卡片目标词 lemma → 状态；同一 lemma 出现在多张卡时取最早到期的那张
export function wordCards(now: number): Map<string, WordCard> {
  const { dayEnd } = dayRange(now)
  const found = new Map<string, WordCard>()
  for (const body of readAll()) {
    const info: WordCard = {
      cardId: body.id,
      state: wordState(body.srs, dayEnd),
      stability: body.srs.stability,
    }
    for (const item of body.targets) {
      if (!found.has(item.lemma)) {
        found.set(item.lemma, info)
      }
    }
  }
  return found
}

// 查词气泡的 cardId：优先同 articleId+sid 且含该 lemma 的卡，其次任意含该 lemma 的卡
export function findCard(input: LemmaFind): string | null {
  return findLemma({
    lemma: input.lemma,
    articleId: input.articleId ?? null,
    sid: input.sid ?? null,
  })
}
