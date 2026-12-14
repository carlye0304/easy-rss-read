import type { Card } from '@easy-rss/shared'
import { previewNext } from '@/domains/cards/domain/scheduler'
import type { CountRange } from '@/domains/cards/infrastructure/card-counts'
import { readCard } from '@/domains/cards/infrastructure/card-rows'
import type { CardBody } from '@/domains/cards/infrastructure/card-rows'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

// 每天最多引入的新卡数
const NEW_DAILY = 20

export function newLeft(newToday: number): number {
  return Math.max(0, NEW_DAILY - newToday)
}

export function toCard(body: CardBody, now: number): Card {
  return { ...body, next: previewNext(body.srs, now) }
}

export function mustCard(id: string): CardBody {
  return readCard(id) ?? fail(ERR_CODE.NOT_FOUND, 'Card not found', HTTP_STATUS.NOT_FOUND)
}

// 按服务器本地时区的 0 点切分“今天”
export function dayRange(now: number): CountRange {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
  return { now, dayStart: start.getTime(), dayEnd: end.getTime() }
}
