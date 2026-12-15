import { useEffect, useRef } from 'react'
import type { BoardArt } from '@easy-rss/shared'
import { addBoardArt, dropBoardArt } from '@/api/boards'
import type { SheetView } from '@/domain/route'
import { DETENT, afterDropArt, pickActiveArt } from '@/domain/studio/split'
import type { Detent } from '@/domain/studio/split'
import {
  fixStudioBoard,
  openStudio,
  setStudioArt,
  showUndo,
} from '@/store/app-store'
import { applyView, makeNewBoard, openBoard, switchBoard } from '@/store/board-store'

export interface SyncStudioIn {
  readonly routeBoardId: string | null
  readonly routeArtId: string | null
  readonly routeSid: string | null
  readonly routeView: SheetView
  readonly viewBoardId: string | null
  readonly articles: readonly BoardArt[]
  readonly fallbackArtId: string | null
  readonly enrolledRef: { current: Set<string> }
  readonly setDetent: React.Dispatch<React.SetStateAction<Detent>>
}

export function useStudioSync(input: SyncStudioIn): void {
  _useBoardSync(input.routeBoardId)
  _useArtSync(input)
  _useSidCollapse(input.routeSid, input.setDetent)
  _useViewLift(input.routeView, input.setDetent)
}

export function switchStudySet(boardId: string): void {
  void switchBoard(boardId).then((view) => {
    openStudio(view.board.id, view.articles[0]?.id ?? null)
  })
}

export function createStudySet(articleId: string | null): void {
  void makeNewBoard().then((view) => {
    openStudio(view.board.id, articleId)
  })
}

export function collectTabArt(
  boardId: string | null,
  artId: string,
  alreadyBound: boolean,
  enrolledRef: { current: Set<string> },
): void {
  setStudioArt(artId)
  if (!boardId || alreadyBound) {
    return
  }
  enrolledRef.current.add(`${boardId}:${artId}`)
  void addBoardArt(boardId, artId).then((view) => {
    applyView(view)
    showUndo(() => { void dropBoardArt(boardId, artId).then(applyView) })
  })
}

export function removeTabArt(input: {
  readonly boardId: string | null
  readonly articles: readonly BoardArt[]
  readonly artId: string
  readonly activeArtId: string | null
  readonly enrolledRef: { current: Set<string> }
}): void {
  const { boardId, articles, artId, activeArtId, enrolledRef } = input
  if (!boardId) {
    return
  }
  enrolledRef.current.add(`${boardId}:${artId}`)
  setStudioArt(afterDropArt(articles, artId, activeArtId))
  void dropBoardArt(boardId, artId).then((view) => {
    applyView(view)
    showUndo(() => {
      void addBoardArt(boardId, artId).then((restored) => {
        applyView(restored)
        setStudioArt(artId)
      })
    })
  })
}

export function orderBoardArts(
  articles: readonly BoardArt[],
  order: readonly string[] | undefined,
): readonly BoardArt[] {
  if (!order || order.length === 0) {
    return articles
  }
  const map = new Map(articles.map((item) => [item.id, item]))
  const out: BoardArt[] = []
  for (const id of order) {
    const found = map.get(id)
    if (found) {
      out.push(found)
      map.delete(id)
    }
  }
  return [...out, ...map.values()]
}

export function swapTabIds(
  ids: readonly string[],
  fromId: string,
  toId: string,
): readonly string[] {
  const fromIdx = ids.indexOf(fromId)
  const toIdx = ids.indexOf(toId)
  if (fromIdx < 0 || toIdx < 0) {
    return ids
  }
  const next = [...ids]
  next.splice(fromIdx, 1)
  next.splice(toIdx, 0, fromId)
  return next
}

function _useBoardSync(routeBoardId: string | null): void {
  useEffect(() => {
    let cancelled = false
    void openBoard(routeBoardId).then((view) => {
      if (!cancelled) {
        fixStudioBoard(view.board.id)
      }
    }).catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [routeBoardId])
}

function _useArtSync(input: SyncStudioIn): void {
  const { viewBoardId, routeBoardId, routeArtId, articles, fallbackArtId, enrolledRef } = input
  useEffect(() => {
    if (!viewBoardId || (routeBoardId && routeBoardId !== viewBoardId)) {
      return
    }
    if (!routeArtId) {
      const next = pickActiveArt(null, articles, fallbackArtId)
      if (next) {
        setStudioArt(next)
      }
      return
    }
    const key = `${viewBoardId}:${routeArtId}`
    if (articles.some((item) => item.id === routeArtId) || enrolledRef.current.has(key)) {
      return
    }
    enrolledRef.current.add(key)
    void addBoardArt(viewBoardId, routeArtId).then(applyView).catch(() => undefined)
  }, [viewBoardId, routeBoardId, routeArtId, articles, fallbackArtId, enrolledRef])
}

function _useSidCollapse(
  sid: string | null,
  setDetent: React.Dispatch<React.SetStateAction<Detent>>,
): void {
  useEffect(() => {
    if (sid) {
      setDetent(DETENT.PEEK)
    }
  }, [sid, setDetent])
}

function _useViewLift(
  view: SheetView,
  setDetent: React.Dispatch<React.SetStateAction<Detent>>,
): void {
  const prevRef = useRef(view)
  useEffect(() => {
    if (prevRef.current !== view) {
      prevRef.current = view
      setDetent((cur) => (cur === DETENT.PEEK ? DETENT.HALF : cur))
    }
  }, [view, setDetent])
}
