import { CONFIG_FROM, RSS_MODE } from '@easy-rss/shared'
import type { ConfigFrom, RssConfig, RssMode } from '@easy-rss/shared'
import { readEnv } from '@/config/env'
import { readSaved, writeSaved } from '@/domains/feeds/infrastructure/config-store'
import type { ConfigInput } from '@/domains/feeds/infrastructure/config-store'
import { cleanBaseUrl } from '@/gateway/freshrss'
import type { RssAuth } from '@/gateway/freshrss'

export interface ActiveAuth {
  readonly auth: RssAuth
  readonly from: ConfigFrom
  readonly mode: RssMode
}

export function activeAuth(): ActiveAuth {
  const saved = readSaved()
  if (saved?.url && saved.user) {
    return _withMode(saved, CONFIG_FROM.SAVED)
  }
  const env = readEnv()
  const auth: RssAuth = {
    url: cleanBaseUrl(env.rssUrl),
    user: env.rssUser,
    pass: env.rssPass,
    apiPass: env.rssApiPass,
  }
  return _withMode(auth, auth.user ? CONFIG_FROM.ENV : CONFIG_FROM.NONE)
}

export function readConfig(): RssConfig {
  const active = activeAuth()
  const saved = readSaved()
  return {
    url: active.auth.url,
    user: active.auth.user,
    mode: active.mode,
    hasPass: active.auth.pass !== '',
    hasApiPass: active.auth.apiPass !== '',
    from: active.from,
    lastSync: saved?.lastSync ?? null,
    lastError: saved?.lastError ?? '',
  }
}

export function storeConfig(input: ConfigInput): void {
  writeSaved({ ...input, url: cleanBaseUrl(input.url) })
}

function _withMode(auth: RssAuth, from: ConfigFrom): ActiveAuth {
  const mode = auth.apiPass ? RSS_MODE.GREADER : RSS_MODE.BASIC
  return {
    auth: {
      url: cleanBaseUrl(auth.url),
      user: auth.user,
      pass: auth.pass,
      apiPass: auth.apiPass,
    },
    from,
    mode,
  }
}
