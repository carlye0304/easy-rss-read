import type { ZodType } from 'zod'
import { apiErrorSchema } from '@easy-rss/shared'

const REQ_TIMEOUT_MS = 12_000
const ACCEPT_JSON = 'application/json'

export const HTTP = Object.freeze({
  GET: 'GET',
  POST: 'POST',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
} as const)

export type HttpMethod = (typeof HTTP)[keyof typeof HTTP]

export interface ReqOpts {
  readonly method?: HttpMethod
  readonly body?: object
  readonly timeout?: number
}

// 统一的后端请求出口：超时、错误码解析与 Zod 响应校验都在这里完成
export async function request<T>(
  url: string,
  schema: ZodType<T>,
  opts: ReqOpts = {},
): Promise<T> {
  const init: RequestInit = {
    method: opts.method ?? HTTP.GET,
    headers: { Accept: ACCEPT_JSON },
    signal: AbortSignal.timeout(opts.timeout ?? REQ_TIMEOUT_MS),
  }
  if (opts.body) {
    init.headers = { Accept: ACCEPT_JSON, 'Content-Type': ACCEPT_JSON }
    init.body = JSON.stringify(opts.body)
  }
  const res = await fetch(url, init)
  const raw: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(_errorText(raw, res.status))
  }
  return schema.parse(raw)
}

export function withQuery(url: string, query: Readonly<Record<string, string | undefined>>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value) {
      params.set(key, value)
    }
  }
  const text = params.toString()
  return text ? `${url}?${text}` : url
}

export function seg(value: string): string {
  return encodeURIComponent(value)
}

function _errorText(raw: unknown, status: number): string {
  const parsed = apiErrorSchema.safeParse(raw)
  if (parsed.success) {
    return `${parsed.data.code}: ${parsed.data.message}`
  }
  return `HTTP ${String(status)}`
}
