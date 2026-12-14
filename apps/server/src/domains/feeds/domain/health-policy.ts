import { HEALTH_STATE } from '@easy-rss/shared'
import type { HealthInfo } from '@easy-rss/shared'

const SERVICE_NAME = 'easy-rss-server'

export function evaluateHealth(sqliteOk: boolean, now: number): HealthInfo {
  return {
    status: sqliteOk ? HEALTH_STATE.OK : HEALTH_STATE.DEGRADED,
    service: SERVICE_NAME,
    sqlite: sqliteOk,
    checkedAt: now,
  }
}
