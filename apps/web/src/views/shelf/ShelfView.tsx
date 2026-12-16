import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactElement, ReactNode, RefObject } from 'react'
import type { Article, Board } from '@easy-rss/shared'
import { BlankCover, NotebookCover } from '@/components/shelf/NotebookCover'
import { firstBoardId, hasArtBoard } from '@/domain/shelf'
import type { ArtBoards } from '@/domain/shelf'
import { PANEL, SIDE_MODE, openStudio, setPanel, useApp } from '@/store/app-store'
import { loadBoards, makeNewBoard, useBoard } from '@/store/board-store'
import {
  collectArt,
  setShelfScroll,
  shelfStore,
  syncArtBoards,
  useShelf,
} from '@/store/shelf-store'
import type { ShelfSnap } from '@/store/shelf-store'
import { ShelfStream } from '@/views/shelf/ShelfStream'
import { flipOpenCover } from '@/views/shelf/shelfGhost'
import { useStoryDrag } from '@/views/shelf/useStoryDrag'
import '@/styles/shelf.css'

const SCROLL_SEL = '.shelf-room'
const EVT_SCROLL = 'scroll'

export function ShelfView({ learnStrip }: { readonly learnStrip?: ReactNode }): ReactElement {
  const app = useApp()
  const { boards } = useBoard()
  const shelf = useShelf()
  const bodyRef = useRef<HTMLElement>(null)
  const booksRef = useRef<HTMLDivElement>(null)
  useShelfSync(bodyRef, boards)
  const drag = useStoryDrag({
    shelfRef: bodyRef,
    booksRef,
    canDrop: (boardId, articleId) => !hasArtBoard(shelf.artBoards, boardId, articleId),
    onDrop: (boardId, articleId) => void collectArt(boardId, articleId),
  })

  return (
    <section ref={bodyRef} className="shelf-body" aria-label="Library">
      <BookRack
        booksRef={booksRef}
        boards={boards}
        shelf={shelf}
        dragArtId={drag.dragArtId}
        acceptId={drag.acceptId}
      />
      {learnStrip}
      <ShelfStream
        scope={app.prefs.scope}
        feedId={app.prefs.feedId}
        boards={boards}
        artBoards={shelf.artBoards}
        dragArtId={drag.dragArtId}
        onOpenArt={(art) => _openStory(art, drag.consumeDrag(), shelf.artBoards, boards)}
        onCollect={(boardId, articleId) => void collectArt(boardId, articleId)}
        onNewSet={(articleId) => void _makeAndCollect(articleId)}
        onRssPanel={() => setPanel(PANEL.TYPE)}
        onCardDown={drag.onCardDown}
      />
    </section>
  )
}

function useShelfSync(bodyRef: RefObject<HTMLElement | null>, boards: readonly Board[]): void {
  useLayoutEffect(() => {
    const host = bodyRef.current?.closest<HTMLElement>(SCROLL_SEL) ?? bodyRef.current
    if (!host) {
      return undefined
    }
    host.scrollTop = shelfStore.get().scrollTop
    const onScroll = (): void => {
      setShelfScroll(host.scrollTop)
    }
    host.addEventListener(EVT_SCROLL, onScroll, { passive: true })
    return () => {
      host.removeEventListener(EVT_SCROLL, onScroll)
    }
  }, [bodyRef])

  useEffect(() => {
    if (boards.length === 0) {
      void loadBoards()
      return
    }
    void syncArtBoards(boards)
  }, [boards])
}

function BookRack({
  booksRef,
  boards,
  shelf,
  dragArtId,
  acceptId,
}: {
  readonly booksRef: RefObject<HTMLDivElement | null>
  readonly boards: readonly Board[]
  readonly shelf: ShelfSnap
  readonly dragArtId: string | null
  readonly acceptId: string | null
}): ReactElement {
  return (
    <div className="shelf-rack">
      <div ref={booksRef} className="shelf-books">
        {boards.map((board, index) => (
          <NotebookCover
            key={board.id}
            board={board}
            index={index}
            ready={_isCoverReady(shelf.artBoards, board.id, dragArtId)}
            accept={acceptId === board.id}
            bumped={shelf.bumpId === board.id}
            bumpKey={shelf.bumpSeq}
            onOpen={(boardId, el) => {
              flipOpenCover(el)
              openStudio(boardId, null, SIDE_MODE.MAP)
            }}
          />
        ))}
        <BlankCover
          onCreate={() => {
            void makeNewBoard()
          }}
        />
      </div>
      <div className="shelf-ledge" aria-hidden="true" />
    </div>
  )
}

function _isCoverReady(map: ArtBoards, boardId: string, dragArtId: string | null): boolean {
  return dragArtId !== null && !hasArtBoard(map, boardId, dragArtId)
}

function _openStory(
  article: Article,
  suppressed: boolean,
  map: ArtBoards,
  boards: readonly Board[],
): void {
  if (suppressed) {
    return
  }
  openStudio(firstBoardId(map, article.id, boards), article.id, SIDE_MODE.NONE)
}

async function _makeAndCollect(articleId: string): Promise<void> {
  const view = await makeNewBoard()
  await collectArt(view.board.id, articleId)
}
