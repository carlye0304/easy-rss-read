import { describe, expect, it } from 'vitest'
import {
  AI_ENGINE,
  CONFIG_FROM,
  EDGE_KIND,
  FONT_FACE,
  NODE_KIND,
  PARA_KIND,
  PREFS_BASE,
  READ_SCOPE,
  RSS_MODE,
  SRS_GRADE,
  THEME_MODE,
  WORD_STATE,
  artPatchSchema,
  boardInSchema,
  cardInSchema,
  cleanInSchema,
  edgeInSchema,
  lookupInSchema,
  lookupResSchema,
  nodeInSchema,
  prefsEditSchema,
  reviewInSchema,
  rssConfigSchema,
  rssInputSchema,
  transInSchema,
} from '@/index'

describe('shared schemas and frozen enums', () => {
  it('validates feed config, article patch and prefs edits strictly', () => {
    expect(rssInputSchema.parse({ url: 'https://rss.spiralpuff.com', user: 'carl' })).toMatchObject({
      url: 'https://rss.spiralpuff.com',
      user: 'carl',
    })
    expect(() => rssInputSchema.parse({ url: 'https://rss.spiralpuff.com', user: 'carl', extra: 1 })).toThrow()
    expect(rssConfigSchema.parse({
      url: 'https://rss.spiralpuff.com',
      user: 'carl',
      mode: RSS_MODE.BASIC,
      hasPass: true,
      hasApiPass: false,
      from: CONFIG_FROM.ENV,
      lastSync: null,
      lastError: '',
    }).mode).toBe(RSS_MODE.BASIC)
    expect(artPatchSchema.parse({ read: true, readPos: { pid: 'p1', ratio: 0.4 } }).read).toBe(true)
    expect(prefsEditSchema.parse({
      theme: THEME_MODE.AUTO,
      font: FONT_FACE.SERIF,
      fontSize: PREFS_BASE.FONT_SIZE,
      scope: READ_SCOPE.UNREAD,
    }).fontSize).toBe(20)
  })

  it('validates AI, SRS card and MarginNote board contracts', () => {
    expect(cleanInSchema.parse({ articleId: 'a1' }).articleId).toBe('a1')
    expect(transInSchema.parse({ articleId: 'a1', pids: ['p1'] }).pids).toEqual(['p1'])
    expect(lookupInSchema.parse({ word: 'aligned', articleId: 'a1', sid: 'p1-s0' }).word).toBe('aligned')
    expect(lookupResSchema.parse({
      word: 'aligned',
      lemma: 'align',
      ipa: '/əˈlaɪn/',
      pos: 'v.',
      meaning: '对齐',
      sentTrans: '模型对齐。',
      cardId: null,
      state: WORD_STATE.LOOKED,
      looks: 1,
      audio: '',
      engine: AI_ENGINE.LOCAL,
    }).state).toBe(WORD_STATE.LOOKED)
    expect(cardInSchema.parse({ articleId: 'a1', sid: 'p1-s0', word: 'align' }).sid).toBe('p1-s0')
    expect(reviewInSchema.parse({ grade: SRS_GRADE.GOOD }).grade).toBe('good')
    expect(boardInSchema.parse({ name: 'LLM' }).name).toBe('LLM')
    expect(nodeInSchema.parse({
      kind: NODE_KIND.EXCERPT,
      anchor: { articleId: 'a1', pid: 'p1', sid: 'p1-s0' },
    }).kind).toBe('excerpt')
    expect(edgeInSchema.parse({ from: 'n1', to: 'n2', kind: EDGE_KIND.RELATION }).kind).toBe('relation')
    expect(PARA_KIND.CODE).toBe('code')
  })
})
