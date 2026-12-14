import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HEALTH_STATE, healthSchema } from '@easy-rss/shared'
import { createApp } from '@/app'
import { closeDb } from '@/infra/db'

describe('GET /api/health', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
  })

  afterEach(() => {
    closeDb()
  })

  it('returns healthy SQLite status matching shared contract', async () => {
    const app = createApp()
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    const body = healthSchema.parse(await res.json())
    expect(body.status).toBe(HEALTH_STATE.OK)
    expect(body.sqlite).toBe(true)
  })

  it('returns structured 404 for unknown endpoints', async () => {
    const app = createApp()
    const res = await app.request('/api/missing')
    expect(res.status).toBe(404)
  })
})
