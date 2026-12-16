import type { Board } from '@easy-rss/shared'
import { addBoardArt, dropBoardArt, fetchBoard } from '@/api/boards'
import {
  boardSyncKey,
  hasArtBoard,
  indexArtBoards,
  syncViewArts,
} from '@/domain/shelf'
import type { ArtBoards } from '@/domain/shelf'
import { showUndo } from '@/store/app-store'
import { applyView, boardStore } from '@/store/board-store'
import { createStore, useStore } from '@/store/core'

const BUMP_MS = 1200

export interface ShelfSnap {
  readonly artBoards: ArtBoards
  readonly syncKey: string
  readonly bumpId: string | null
  readonly bumpSeq: number
  readonly scrollTop: number
}

export const shelfStore = createStore<ShelfSnap>({
  artBoards: {},
  syncKey: '',
  bumpId: null,
  bumpSeq: 0,
  scrollTop: 0,
})

let reqSeq = 0
let bumpCount = 0
let bumpTimer: ReturnType<typeof setTimeout> | undefined

export function useShelf(): ShelfSnap {
  return useStore(shelfStore)
}

export function setShelfScroll(scrollTop: number): void {
  shelfStore.set({ scrollTop })
}

export async function syncArtBoards(boards: readonly Board[]): Promise<void> {
  if (boards.length === 0) {
    shelfStore.set({ artBoards: {}, syncKey: '' })
    return
  }
  const key = boardSyncKey(boards)
  if (key === shelfStore.get().syncKey) {
    return
  }
  reqSeq += 1
  const seq = reqSeq
  try {
    const views = await Promise.all(boards.map((item) => fetchBoard(item.id)))
    if (seq !== reqSeq) {
      return
    }
    const latest = boardStore.get().boards
    const nextBoards = latest.length > 0 ? latest : boards
    shelfStore.set({
      artBoards: indexArtBoards(views, nextBoards),
      syncKey: boardSyncKey(nextBoards),
    })
  } catch {
    // 网络暂时异常时保留上一份已知归属状态
  }
}

export async function collectArt(boardId: string, articleId: string): Promise<boolean> {
  if (hasArtBoard(shelfStore.get().artBoards, boardId, articleId)) {
    return false
  }
  reqSeq += 1
  const view = await addBoardArt(boardId, articleId)
  applyView(view)
  const boards = boardStore.get().boards
  const artBoards = syncViewArts(shelfStore.get().artBoards, view, boards)
  _triggerBump(boardId, artBoards, boardSyncKey(boards))
  showUndo(() => {
    void uncollectArt(boardId, articleId)
  })
  return true
}

export async function uncollectArt(boardId: string, articleId: string): Promise<void> {
  reqSeq += 1
  const view = await dropBoardArt(boardId, articleId)
  applyView(view)
  const boards = boardStore.get().boards
  shelfStore.set({
    artBoards: syncViewArts(shelfStore.get().artBoards, view, boards),
    syncKey: boardSyncKey(boards),
  })
}

function _triggerBump(boardId: string, artBoards: ArtBoards, syncKey: string): void {
  clearTimeout(bumpTimer)
  bumpCount += 1
  const seq = bumpCount
  shelfStore.set({
    artBoards,
    syncKey,
    bumpId: boardId,
    bumpSeq: seq,
  })
  bumpTimer = setTimeout(() => {
    if (shelfStore.get().bumpSeq === seq) {
      shelfStore.set({ bumpId: null })
    }
  }, BUMP_MS)
}
