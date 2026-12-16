import { randomUUID } from 'node:crypto'
import type { CardDrop, CardSaved, CardTarget } from '@easy-rss/shared'
import { mustCard, toCard } from '@/domains/cards/application/card-shape'
import { readStats } from '@/domains/cards/application/cards'
import { newSrs } from '@/domains/cards/domain/scheduler'
import { addTarget, dropLemma } from '@/domains/cards/domain/targets'
import {
  deleteCard,
  insertCard,
  readBySent,
  saveTargets,
} from '@/domains/cards/infrastructure/card-rows'
import type { CardBody } from '@/domains/cards/infrastructure/card-rows'
import { withTx } from '@/infra/db'

export interface CardDraft {
  articleId: string | null
  pid: string | null
  sid: string | null
  text: string
  trans: string
  target: CardTarget | null
  title: string
  feedTitle: string
  color: string
}

// 同 (articleId, sid) 已有卡 → 追加目标词（lemma 去重），merged=true；sid 为 null 时总是新建
export function saveCard(draft: CardDraft, now: number): CardSaved {
  return withTx((): CardSaved => {
    const old = draft.articleId && draft.sid ? readBySent(draft.articleId, draft.sid) : null
    if (old) {
      const targets = addTarget(old.targets, draft.target)
      saveTargets(old.id, targets)
      return { card: toCard({ ...old, targets }, now), merged: true, stats: readStats(now) }
    }
    const { target, ...rest } = draft
    const body: CardBody = {
      ...rest,
      id: randomUUID(),
      targets: addTarget([], target),
      srs: newSrs(now),
      createdAt: now,
    }
    insertCard(body)
    return { card: toCard(body, now), merged: false, stats: readStats(now) }
  })
}

export function dropCard(id: string, now: number): CardDrop {
  return withTx((): CardDrop => {
    deleteCard(id)
    return { id, card: null, stats: readStats(now) }
  })
}

// 移除单个目标词；若删完最后一个目标词则整卡删除（card=null）
export function dropTarget(id: string, lemma: string, now: number): CardDrop {
  return withTx((): CardDrop => {
    const body = mustCard(id)
    const targets = dropLemma(body.targets, lemma)
    if (targets.length === 0) {
      deleteCard(id)
      return { id, card: null, stats: readStats(now) }
    }
    saveTargets(id, targets)
    return { id, card: toCard({ ...body, targets }, now), stats: readStats(now) }
  })
}
