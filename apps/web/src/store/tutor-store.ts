import { TUTOR_ACT } from '@easy-rss/shared'
import type { TutorView } from '@easy-rss/shared'
import {
  fetchTutor,
  patchTutorStep,
  postFoldBr,
  postNewChat,
  postPromBr,
  postTutorChat,
  postTutorNext,
  startTutor,
} from '@/api/tutor'
import { SIDE_MODE, openSource, openStudio, setSide } from '@/store/app-store'
import { loadBoards, openBoard, switchBoard } from '@/store/board-store'
import { createStore, useStore } from '@/store/core'

export const PILL_MODE = Object.freeze({
  ORB: 'orb',
  PILL: 'pill',
  HISTORY: 'history',
} as const)

export type PillMode = (typeof PILL_MODE)[keyof typeof PILL_MODE]

export interface TutorSnap {
  readonly view: TutorView | null
  readonly pillMode: PillMode
  readonly replyOpen: boolean
  readonly activeBrId: string | null
  readonly actNote: string | null
  readonly busy: boolean
  readonly err: boolean
}

const NOTE_MS = 3800
let noteTimer: ReturnType<typeof setTimeout> | undefined

export const tutorStore = createStore<TutorSnap>({
  view: null,
  pillMode: PILL_MODE.ORB,
  replyOpen: false,
  activeBrId: null,
  actNote: null,
  busy: false,
  err: false,
})

export function useTutor(): TutorSnap {
  return useStore(tutorStore)
}

export function isPillOpen(mode: PillMode): boolean {
  return mode !== PILL_MODE.ORB
}

export function toggleIsland(): void {
  const cur = tutorStore.get().pillMode
  if (cur === PILL_MODE.ORB) {
    tutorStore.set({ pillMode: PILL_MODE.PILL })
    return
  }
  tutorStore.set({ pillMode: PILL_MODE.ORB, replyOpen: false })
}

export function setPillMode(pillMode: PillMode): void {
  tutorStore.set({ pillMode, replyOpen: pillMode === PILL_MODE.ORB ? false : tutorStore.get().replyOpen })
}

export function closeReply(): void {
  tutorStore.set({ replyOpen: false })
}

export function selectBranch(branchId: string | null): void {
  tutorStore.set({ activeBrId: branchId })
}

export async function loadTutor(boardId: string): Promise<void> {
  tutorStore.set({ busy: true, err: false })
  try {
    const view = await fetchTutor(boardId)
    tutorStore.set({ view, activeBrId: view.activeBrId, busy: false })
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function beginTopic(topic: string, boardId?: string): Promise<void> {
  const clean = topic.trim()
  if (!clean) {
    return
  }
  tutorStore.set({ busy: true, err: false, pillMode: PILL_MODE.ORB, replyOpen: false })
  try {
    const view = await startTutor({ topic: clean, boardId })
    tutorStore.set({ view, activeBrId: null, busy: false })
    await Promise.all([loadBoards(), openBoard(view.boardId)])
    openStudio(view.boardId, view.steps[0]?.articleId ?? null, SIDE_MODE.NONE)
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function askTutor(boardId: string, text: string, articleId?: string | null): Promise<void> {
  const clean = text.trim()
  if (!clean) {
    return
  }
  const snap = tutorStore.get()
  const prevSteps = snap.view?.steps.length ?? 0
  tutorStore.set({ busy: true, err: false })
  try {
    const view = await postTutorChat(boardId, {
      text: clean,
      articleId: articleId || undefined,
      branchId: snap.activeBrId || undefined,
    })
    await _afterChat(boardId, view, prevSteps, snap.pillMode)
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function startFreshChat(boardId: string): Promise<void> {
  tutorStore.set({ busy: true, err: false })
  try {
    const view = await postNewChat(boardId)
    tutorStore.set({ view, activeBrId: null, busy: false })
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function foldActiveBr(boardId: string, branchId: string): Promise<void> {
  tutorStore.set({ busy: true, err: false })
  try {
    const view = await postFoldBr(boardId, branchId)
    tutorStore.set({ view, activeBrId: null, busy: false, replyOpen: false })
    if (view.lastAct?.label) {
      _flashNote(view.lastAct.label)
    }
    await switchBoard(boardId)
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function promActiveBr(boardId: string, branchId: string): Promise<void> {
  tutorStore.set({ busy: true, err: false })
  try {
    const view = await postPromBr(boardId, branchId)
    tutorStore.set({ view, activeBrId: null, busy: false, replyOpen: false })
    if (view.lastAct?.label) {
      _flashNote(view.lastAct.label)
    }
    await Promise.all([loadBoards(), switchBoard(boardId)])
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function fetchNextStep(boardId: string): Promise<void> {
  tutorStore.set({ busy: true, err: false })
  try {
    const view = await postTutorNext(boardId)
    tutorStore.set({ view, busy: false })
    await switchBoard(boardId)
    const last = view.steps[view.steps.length - 1]
    if (last) {
      openSource({ articleId: last.articleId, pid: null, sid: null })
    }
  } catch {
    tutorStore.set({ busy: false, err: true })
  }
}

export async function relayNextStep(
  boardId: string,
  stepId: string,
  nextArtId: string,
): Promise<void> {
  try {
    const view = await patchTutorStep(boardId, stepId, { done: true })
    tutorStore.set({ view })
  } catch {
    tutorStore.set({ err: true })
  }
  openSource({ articleId: nextArtId, pid: null, sid: null })
}

export function openFocus(articleId: string, pid: string | null): void {
  tutorStore.set({ pillMode: PILL_MODE.ORB, replyOpen: false })
  openSource({ articleId, pid, sid: null })
}

function _flashNote(note: string): void {
  clearTimeout(noteTimer)
  tutorStore.set({ actNote: note })
  noteTimer = setTimeout(() => { tutorStore.set({ actNote: null }) }, NOTE_MS)
}

async function _afterChat(boardId: string, view: TutorView, prevSteps: number, mode: PillMode): Promise<void> {
  const actKind = view.lastAct?.kind
  const isCanvas = actKind === TUTOR_ACT.CANVAS
  tutorStore.set({
    view,
    activeBrId: view.activeBrId,
    busy: false,
    replyOpen: !isCanvas && mode === PILL_MODE.PILL,
  })
  if (view.lastAct?.label) {
    _flashNote(view.lastAct.label)
  }
  if (isCanvas || actKind === TUTOR_ACT.BRANCH || view.steps.length > prevSteps) {
    await switchBoard(boardId)
    if (isCanvas || actKind === TUTOR_ACT.BRANCH) {
      setSide(SIDE_MODE.MAP)
    }
  }
}
