import type { PrefsEdit, UserPrefs } from '@easy-rss/shared'
import { basePrefs, mergePrefs } from '@/domains/feeds/domain/prefs'
import { readPrefsRow, savePrefsRow } from '@/domains/feeds/infrastructure/prefs-store'

export function readPrefs(now: number): UserPrefs {
  return readPrefsRow() ?? basePrefs(now)
}

export function editPrefs(edit: PrefsEdit, now: number): UserPrefs {
  const next = mergePrefs(readPrefs(now), edit, now)
  savePrefsRow(next)
  return next
}
