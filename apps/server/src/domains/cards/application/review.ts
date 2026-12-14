import type { ReviewOut, SrsGrade } from '@easy-rss/shared'
import { mustCard, toCard } from '@/domains/cards/application/card-shape'
import { readStats } from '@/domains/cards/application/cards'
import { gradeSrs } from '@/domains/cards/domain/scheduler'
import { addReview } from '@/domains/cards/infrastructure/card-counts'
import { saveSrs } from '@/domains/cards/infrastructure/card-rows'
import { withTx } from '@/infra/db'

// 评分后更新调度状态，并记一条复习记录（用于统计今日完成数）
export function reviewCard(id: string, grade: SrsGrade, now: number): ReviewOut {
  return withTx((): ReviewOut => {
    const body = mustCard(id)
    const srs = gradeSrs(body.srs, grade, now)
    saveSrs(id, srs)
    addReview(id, grade, now)
    return { card: toCard({ ...body, srs }, now), stats: readStats(now) }
  })
}
