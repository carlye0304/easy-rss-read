import type { ReactElement } from 'react'
import { BrandMark, TypeGlyph } from '@/components/chrome/Glyphs'
import { RoomSwitcher } from '@/components/chrome/RoomSwitcher'
import { BoardPanel } from '@/views/board/BoardPanel'
import { ReaderView } from '@/views/reader/ReaderView'
import { ReviewView } from '@/views/review/ReviewView'
import { ShelfView } from '@/views/shelf/ShelfView'
import { ShellPopovers } from '@/views/ShellPopovers'
import { StudioView } from '@/views/studio/StudioView'
import { ShelfLearnStrip, TutorBriefStage, TutorIslandHost } from '@/views/tutor/TutorPane'
import { shellAct, useShell } from '@/views/useShell'
import type { ShellModel } from '@/views/useShell'

export function Shell(): ReactElement {
  const model = useShell()
  const { app, feeds, reader, review } = model
  const room = app.route.room
  const dueCount = review.stats?.dueCount ?? 0

  return (
    <div
      className="shell"
      data-native={String(model.isNative)}
      data-room={room}
      data-lookup={Boolean(reader.look) || undefined}
    >
      {feeds.syncing ? <div className="sync-bar" aria-hidden="true" /> : null}
      <RoomSwitcher
        room={room}
        dueCount={dueCount}
        bump={reader.cardBump}
        onRoom={model.onSelectRoom}
      />
      <RoomStage model={model} />
      <ShellPopovers model={model} />
    </div>
  )
}

function RoomStage({ model }: { readonly model: ShellModel }): ReactElement {
  const room = model.app.route.room
  if (shellAct.isReview(room)) {
    return (
      <main className="room-main">
        <ReviewView />
      </main>
    )
  }
  if (shellAct.isShelf(room)) {
    return (
      <main className="room-main shelf-room room-enter">
        <header className="topline shelf-top">
          <BrandMark />
          <button
            type="button"
            aria-label="Appearance"
            title="Appearance"
            aria-pressed={shellAct.isTypeOpen(model.app.panel)}
            onClick={shellAct.toggleType}
          >
            <TypeGlyph />
          </button>
        </header>
        <ShelfView learnStrip={<ShelfLearnStrip />} />
      </main>
    )
  }
  return (
    <main className="room-main">
      <StudioView
        isMobile={model.isMobile}
        renderReader={(onLocate) => <ReaderView onLocateNode={onLocate} />}
        boardPane={<BoardPanel compact={model.isMobile} />}
        briefPane={<TutorBriefStage />}
        islandPane={<TutorIslandHost />}
      />
    </main>
  )
}
