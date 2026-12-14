import type { HealthInfo } from '@easy-rss/shared'
import { evaluateHealth } from '@/domains/feeds/domain/health-policy'
import { probeSqlite } from '@/domains/feeds/infrastructure/sqlite-probe'

export function checkHealth(now: number): HealthInfo {
  return evaluateHealth(probeSqlite(), now)
}
