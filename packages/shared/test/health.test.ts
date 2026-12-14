import { describe, expect, it } from 'vitest'
import { HEALTH_STATE, VIEW_MODE, healthSchema } from '@/index'

describe('shared health schema', () => {
  it('validates clean health info', () => {
    const parsed = healthSchema.parse({
      status: HEALTH_STATE.OK,
      service: 'easy-rss-server',
      sqlite: true,
      checkedAt: 1700000000000,
    })
    expect(parsed.status).toBe(HEALTH_STATE.OK)
    expect(VIEW_MODE.READ).toBe('read')
  })
})
