import type { ArtDetail, LookupRes, Para, ParaTrans } from '@easy-rss/shared'
import { fetchArticle, patchArticle } from '@/api/feeds'
import { cleanArticle, translate } from '@/api/study'
import { isProseKind } from '@/domain/words'
import { appStore, setPrefs } from '@/store/app-store'
import { createStore, useStore } from '@/store/core'
import { syncArticleItem } from '@/store/feed-store'

const POS_DELAY_MS = 2000
const SWEEP_MS = 320

export interface BubbleBox {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly bottom: number
}

export interface WordLook {
  readonly word: string
  readonly sid: string
  readonly pid: string
  readonly sentence: string
  readonly box: BubbleBox
  readonly info: LookupRes | null
  readonly loading: boolean
}

export interface ReaderSnap {
  readonly detail: ArtDetail | null
  readonly loading: boolean
  readonly cleanReady: boolean
  readonly transMap: Readonly<Record<string, ParaTrans>>
  readonly sentPin: Readonly<Record<string, string>>
  readonly transBusy: boolean
  readonly transErr: boolean
  readonly look: WordLook | null
  readonly hoverSid: string | null
  readonly focusSid: string | null
  readonly pulseSid: string | null
  readonly pulseAt: number
  readonly sweepSid: string | null
  readonly cardBump: number
}

export const readerStore = createStore<ReaderSnap>({
  detail: null,
  loading: false,
  cleanReady: false,
  transMap: {},
  sentPin: {},
  transBusy: false,
  transErr: false,
  look: null,
  hoverSid: null,
  focusSid: null,
  pulseSid: null,
  pulseAt: 0,
  sweepSid: null,
  cardBump: 0,
})

let posTimer: ReturnType<typeof setTimeout> | undefined
let sweepTimer: ReturnType<typeof setTimeout> | undefined
let loadSeq = 0

export function useReader(): ReaderSnap {
  return useStore(readerStore)
}

export function activeParas(detail: ArtDetail): readonly Para[] {
  return detail.cleanOn ? detail.paras : detail.raw
}

export async function openDetail(articleId: string, pulseSid: string | null): Promise<void> {
  const cur = readerStore.get()
  if (cur.detail?.id === articleId) {
    if (pulseSid) {
      readerStore.set({ pulseSid, pulseAt: cur.pulseAt + 1, look: null })
    }
    return
  }
  loadSeq += 1
  const seq = loadSeq
  readerStore.set({
    loading: true,
    look: null,
    cleanReady: false,
    transMap: {},
    sentPin: {},
    transErr: false,
    pulseSid,
    pulseAt: pulseSid ? cur.pulseAt + 1 : cur.pulseAt,
  })
  try {
    const detail = await fetchArticle(articleId)
    if (seq !== loadSeq) {
      return
    }
    readerStore.set({ detail, loading: false })
    setPrefs({ articleId })
    if (appStore.get().prefs.bilingual) {
      void loadBilingual(detail)
    }
    if (detail.cleanOn) {
      void _upgradeClean(detail.id, seq)
    }
  } catch {
    if (seq === loadSeq) {
      readerStore.set({ loading: false })
    }
  }
}

export async function toggleClean(): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  const cleanOn = !detail.cleanOn
  const next = { ...detail, cleanOn }
  readerStore.set({ detail: next, cleanReady: false, look: null })
  patchArticle(detail.id, { cleanOn }).catch(() => undefined)
  if (cleanOn) {
    const cleaned = await cleanArticle(detail.id).catch(() => null)
    const cur = readerStore.get().detail
    if (cleaned && cur?.id === detail.id) {
      readerStore.set({ detail: { ...cur, paras: cleaned.paras } })
    }
  }
  const latest = readerStore.get().detail
  if (latest && appStore.get().prefs.bilingual) {
    void loadBilingual(latest)
  }
}

export function toggleBilingual(): void {
  const next = !appStore.get().prefs.bilingual
  setPrefs({ bilingual: next })
  const detail = readerStore.get().detail
  if (next && detail) {
    void loadBilingual(detail)
  }
}

export async function loadBilingual(detail: ArtDetail): Promise<void> {
  const existing = readerStore.get().transMap
  const pids = activeParas(detail)
    .filter((para) => isProseKind(para.kind) && !existing[para.pid])
    .map((para) => para.pid)
  if (pids.length === 0) {
    return
  }
  readerStore.set({ transBusy: true, transErr: false })
  try {
    const out = await translate({ articleId: detail.id, pids })
    if (readerStore.get().detail?.id !== detail.id) {
      return
    }
    const merged: Record<string, ParaTrans> = { ...readerStore.get().transMap }
    for (const item of out.items) {
      merged[item.pid] = item
    }
    readerStore.set({ transMap: merged, transBusy: false })
  } catch {
    readerStore.set({ transBusy: false, transErr: true })
  }
}

export async function toggleSentPin(pid: string, sid: string, text: string): Promise<void> {
  const pins = readerStore.get().sentPin
  if (pins[sid]) {
    const copy = { ...pins }
    delete copy[sid]
    readerStore.set({ sentPin: copy })
    return
  }
  const cached = _findCachedSent(pid, sid)
  if (cached) {
    readerStore.set({ sentPin: { ...pins, [sid]: cached } })
    return
  }
  const out = await translate({ text }).catch(() => null)
  if (out?.text) {
    readerStore.set({ sentPin: { ...readerStore.get().sentPin, [sid]: out.text } })
  }
}

export async function toggleArtStar(): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  const starred = !detail.starred
  readerStore.set({ detail: { ...detail, starred } })
  const updated = await patchArticle(detail.id, { starred })
  syncArticleItem(updated)
}

export async function toggleArtRead(forceRead?: boolean): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  const read = forceRead ?? !detail.read
  if (detail.read === read) {
    return
  }
  readerStore.set({ detail: { ...detail, read } })
  const updated = await patchArticle(detail.id, { read })
  syncArticleItem(updated)
}

export function reportReadPos(pid: string, ratio: number): void {
  const detail = readerStore.get().detail
  if (!detail || !pid) {
    return
  }
  clearTimeout(posTimer)
  const id = detail.id
  posTimer = setTimeout(() => {
    patchArticle(id, { readPos: { pid, ratio } }).catch(() => undefined)
  }, POS_DELAY_MS)
}

export function setHoverSid(hoverSid: string | null): void {
  readerStore.set({ hoverSid })
}

export function setFocusSid(focusSid: string | null): void {
  readerStore.set({ focusSid })
}

export function clearPulse(): void {
  readerStore.set({ pulseSid: null })
}

export function flashSweep(sid: string): void {
  clearTimeout(sweepTimer)
  readerStore.set({ sweepSid: sid })
  sweepTimer = setTimeout(() => {
    readerStore.set({ sweepSid: null })
  }, SWEEP_MS)
}

export function bumpCardBadge(): void {
  readerStore.set({ cardBump: readerStore.get().cardBump + 1 })
}

function _findCachedSent(pid: string, sid: string): string | null {
  const look = readerStore.get().look
  if (look?.sid === sid && look.info?.sentTrans) {
    return look.info.sentTrans
  }
  const para = readerStore.get().transMap[pid]
  const hit = para?.sents.find((item) => item.sid === sid)
  return hit?.trans ?? null
}

async function _upgradeClean(articleId: string, seq: number): Promise<void> {
  const out = await cleanArticle(articleId).catch(() => null)
  const detail = readerStore.get().detail
  if (!out || seq !== loadSeq || detail?.id !== articleId) {
    return
  }
  const changed = out.paras.length !== detail.paras.length
  if (changed) {
    readerStore.set({ detail: { ...detail, paras: out.paras }, cleanReady: true })
  }
}
