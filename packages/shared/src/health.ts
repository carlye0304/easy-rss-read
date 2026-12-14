import { z } from 'zod'

export const HEALTH_STATE = Object.freeze({
  OK: 'ok',
  DEGRADED: 'degraded',
} as const)

export type HealthState = (typeof HEALTH_STATE)[keyof typeof HEALTH_STATE]

const MAX_NAME_LEN = 64

export const healthSchema = z.strictObject({
  status: z.enum([HEALTH_STATE.OK, HEALTH_STATE.DEGRADED]),
  service: z.string().trim().min(1).max(MAX_NAME_LEN),
  sqlite: z.boolean(),
  checkedAt: z.number().int().nonnegative(),
})

export type HealthInfo = z.infer<typeof healthSchema>
