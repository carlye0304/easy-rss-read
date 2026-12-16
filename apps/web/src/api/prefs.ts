import { prefsSchema } from '@easy-rss/shared'
import type { PrefsEdit, UserPrefs } from '@easy-rss/shared'
import { HTTP, request } from '@/api/client'

const PREFS_URL = '/api/prefs'

export async function fetchPrefs(): Promise<UserPrefs> {
  return request(PREFS_URL, prefsSchema)
}

export async function patchPrefs(edit: PrefsEdit): Promise<UserPrefs> {
  return request(PREFS_URL, prefsSchema, {
    method: HTTP.PATCH,
    body: edit,
  })
}
