import { WORD_STATE } from '@easy-rss/shared'
import type { ArtDetail, Para, WordMark } from '@easy-rss/shared'
import { rawParas, readClean, readLooks, wordForms } from '@/domains/ai/application/text'
import { excerptMarks } from '@/domains/boards/application/boards'
import { cardMarks, wordCards } from '@/domains/cards/application/cards'
import { getArticle } from '@/domains/feeds/application/articles'

export function viewArticle(id: string, now: number): ArtDetail {
  const full = getArticle(id)
  const clean = readClean(id, full.html)
  return {
    ...full.article,
    raw: rawParas(full.html),
    paras: clean.paras,
    cleanOn: full.cleanOn,
    readPos: full.readPos,
    words: markWords(clean.paras, now),
    excerpts: excerptMarks(id),
    cards: cardMarks(id),
  }
}

export function markWords(paras: readonly Para[], now: number): WordMark[] {
  const forms = wordForms([...paras])
  const looks = readLooks([...new Set(forms.map((form) => form.lemma))])
  const learned = wordCards(now)
  const marks: WordMark[] = []
  for (const form of forms) {
    const card = learned.get(form.lemma)
    if (card) {
      marks.push({ ...form, ...card })
      continue
    }
    if ((looks.get(form.lemma) ?? 0) > 0) {
      marks.push({
        ...form,
        state: WORD_STATE.LOOKED,
        cardId: null,
        stability: 0,
      })
    }
  }
  return marks
}
