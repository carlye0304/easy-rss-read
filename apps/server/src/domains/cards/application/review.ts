import type { ReviewOut, SrsGrade } from '@easy-rss/shared'
import { mustCard, toCard } from '@/domains/cards/application/card-shape'
import { readStats } from '@/domains/cards/application/cards'
import { gradeSrs } from '@/domains/cards/domain/scheduler'
import { addReview, dropReview, lastReview } from '@/domains/cards/infrastructure/card-counts'
import { saveSrs } from '@/domains/cards/infrastructure/card-rows'
import { withTx } from '@/infra/db'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

// 评分后更新调度状态，并记一条复习记录（含评分前状态，用于统计今日完成数与撤销）
export function reviewCard(id: string, grade: SrsGrade, now: number): ReviewOut {
  return withTx((): ReviewOut => {
    const body = mustCard(id)
    const srs = gradeSrs(body.srs, grade, now)
    saveSrs(id, srs)
    addReview(id, grade, now, body.srs)
    return { card: toCard({ ...body, srs }, now), stats: readStats(now) }
  })
}

// 撤销这张卡最近一次评分：恢复评分前的调度状态并删掉那条复习记录
export function undoReview(id: string, now: number): ReviewOut {
  return withTx((): ReviewOut => {
    const body = mustCard(id)
    const last = lastReview(id)
    const prev = last?.prev ?? fail(ERR_CODE.BAD_INPUT, 'Nothing to undo', HTTP_STATUS.BAD_INPUT)
    saveSrs(id, prev)
    dropReview(last?.id ?? 0)
    return { card: toCard({ ...body, srs: prev }, now), stats: readStats(now) }
  })
}
