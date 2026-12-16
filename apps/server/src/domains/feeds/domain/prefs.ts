import { CANVAS_STYLE, FONT_FACE, PREFS_BASE, READ_SCOPE, THEME_MODE } from '@easy-rss/shared'
import type { PrefsEdit, UserPrefs } from '@easy-rss/shared'

export function basePrefs(now: number): UserPrefs {
  return {
    theme: THEME_MODE.AUTO,
    canvasStyle: CANVAS_STYLE.PAPER,
    fontSize: PREFS_BASE.FONT_SIZE,
    readerWidth: PREFS_BASE.WIDTH_DEF,
    phraseChunk: true,
    font: FONT_FACE.SERIF,
    boardId: null,
    hints: [],
    autoClean: true,
    autoSpeak: false,
    bilingual: false,
    scope: READ_SCOPE.UNREAD,
    feedId: null,
    articleId: null,
    updatedAt: now,
  }
}

export function mergePrefs(current: UserPrefs, edit: PrefsEdit, now: number): UserPrefs {
  const hints = edit.hints ? [...new Set([...current.hints, ...edit.hints])] : current.hints
  return {
    ...current,
    ...edit,
    hints,
    updatedAt: now,
  }
}
