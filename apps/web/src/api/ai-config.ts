import { aiConfigSchema, probeOutSchema } from '@easy-rss/shared'
import type { AiChannel, AiConfig, AiConfigIn, AiTestOut } from '@easy-rss/shared'
import { HTTP, request } from '@/api/client'

const CONFIG_URL = '/api/ai/config'
const TEST_URL = '/api/ai/test'

export function fetchAiConfig(): Promise<AiConfig> {
  return request(CONFIG_URL, aiConfigSchema)
}

export function postAiConfig(input: AiConfigIn): Promise<AiConfig> {
  return request(CONFIG_URL, aiConfigSchema, { method: HTTP.POST, body: input })
}

export function postAiTest(channel: AiChannel): Promise<AiTestOut> {
  return request(TEST_URL, probeOutSchema, { method: HTTP.POST, body: { channel } })
}
