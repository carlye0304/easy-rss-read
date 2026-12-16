import { z } from 'zod'
import { log } from '@/infra/logger'

export interface GoogleSeg {
  src: string
  trans: string
}

const GOOGLE_URL = 'https://translate.googleapis.com/translate_a/single'
const GOOGLE_WAIT_MS = 15_000
const GOOGLE_PARAMS = Object.freeze({
  client: 'gtx',
  sl: 'auto',
  tl: 'zh-CN',
  dt: 't',
})

const segSchema = z.tuple([z.string().nullable(), z.string().nullable()]).rest(z.unknown())
const googleSchema = z.tuple([z.array(segSchema)]).rest(z.unknown())

// Google 免密钥翻译端点；失败（超时、限流、格式变化）一律返回 null，由调用方换下一个引擎
export async function googleTranslate(text: string): Promise<GoogleSeg[] | null> {
  const params = new URLSearchParams({ ...GOOGLE_PARAMS, q: text })
  try {
    const res = await fetch(`${GOOGLE_URL}?${params.toString()}`, {
      signal: AbortSignal.timeout(GOOGLE_WAIT_MS),
    })
    if (!res.ok) {
      log.warn('google translate rejected', { status: res.status })
      return null
    }
    const parsed = googleSchema.safeParse(await res.json())
    if (!parsed.success) {
      log.warn('google translate shape changed')
      return null
    }
    return _toSegs(parsed.data[0])
  } catch (cause) {
    log.warn('google translate failed', { reason: String(cause) })
    return null
  }
}

function _toSegs(rows: z.infer<typeof segSchema>[]): GoogleSeg[] | null {
  const segs = rows
    .filter((row) => row[0] !== null)
    .map((row) => ({ src: row[1] ?? '', trans: row[0] ?? '' }))
  return segs.length > 0 ? segs : null
}
