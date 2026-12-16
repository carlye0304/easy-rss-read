import type { CardTarget } from '@easy-rss/shared'

// 同一句只留一张卡：按 lemma（忽略大小写）去重后追加目标词
export function addTarget(list: CardTarget[], target: CardTarget | null): CardTarget[] {
  if (!target) {
    return list
  }
  const key = target.lemma.toLowerCase()
  if (list.some((item) => item.lemma.toLowerCase() === key)) {
    return list
  }
  return [...list, target]
}

export function dropLemma(list: CardTarget[], lemma: string): CardTarget[] {
  const key = lemma.toLowerCase()
  return list.filter((item) => item.lemma.toLowerCase() !== key)
}
