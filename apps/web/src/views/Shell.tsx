import type { ReactElement } from 'react'
import { KeySheet } from '@/components/chrome/KeySheet'
import { ModeTabs } from '@/components/chrome/ModeTabs'
import { TopBar } from '@/components/chrome/TopBar'
import { TypePanel } from '@/components/chrome/TypePanel'
import { UndoPill } from '@/components/chrome/UndoPill'
import { LibraryPane } from '@/components/library/LibraryPane'
import { BoardView } from '@/views/board/BoardView'
import { ReaderView } from '@/views/reader/ReaderView'
import { ReviewView } from '@/views/review/ReviewView'
import { shellAct, useShell } from '@/views/useShell'
import type { ShellModel } from '@/views/useShell'

export function Shell(): ReactElement {
  const model = useShell()
  const { app, feeds, reader, review } = model
  const mode = app.route.mode
  const hasArticle = Boolean(app.route.articleId)
  const dueCount = review.stats?.dueCount ?? 0
  const doneToday = review.stats?.doneToday ?? 0
  const hideBar = model.isMobile && shellAct.isRead(mode) && hasArticle && model.scrollDown

  return (
    <div
      className="shell"
      data-native={String(model.isNative)}
      data-mode={mode}
      data-lookup={Boolean(reader.look) || undefined}
    >
      {feeds.syncing ? <div className="sync-bar" aria-hidden="true" /> : null}
      <ShellTop model={model} hideBar={hideBar} dueCount={dueCount} doneToday={doneToday} />
      <MainStage model={model} />
      <div className="float-nav">
        <ModeTabs
          mode={mode}
          dueCount={dueCount}
          doneToday={doneToday}
          boardColor={model.boardHue}
          floating
          compact={hideBar}
          bump={reader.bump}
          onSelect={model.onSelectMode}
        />
      </div>
      <ShellPopovers model={model} />
    </div>
  )
}

function ShellTop({
  model,
  hideBar,
  dueCount,
  doneToday,
}: {
  readonly model: ShellModel
  readonly hideBar: boolean
  readonly dueCount: number
  readonly doneToday: number
}): ReactElement {
  const { app, feeds, reader } = model
  const mode = app.route.mode
  const tabs = (
    <ModeTabs mode={mode} dueCount={dueCount} doneToday={doneToday} boardColor={model.boardHue} bump={reader.bump} onSelect={model.onSelectMode} />
  )
  return (
    <TopBar
      mode={mode}
      hasArticle={Boolean(app.route.articleId)}
      sideOpen={app.side}
      dockOpen={app.dock}
      scope={app.prefs.scope}
      syncing={feeds.syncing}
      syncErr={feeds.syncErr}
      cleanOn={reader.detail?.cleanOn ?? true}
      cleanReady={reader.cleanReady}
      bilingual={app.prefs.bilingual}
      transErr={reader.transErr}
      starred={reader.detail?.starred ?? false}
      typeOpen={shellAct.isTypeOpen(app.panel)}
      hideMobile={hideBar}
      tabs={tabs}
      onBack={shellAct.openBack}
      onSide={shellAct.toggleSide}
      onScope={shellAct.setScope}
      onSync={model.onSyncPress}
      onClean={shellAct.toggleClean}
      onTrans={shellAct.toggleBilingual}
      onType={shellAct.toggleType}
      onStar={shellAct.toggleArtStar}
      onDock={shellAct.toggleDock}
    />
  )
}

function MainStage({ model }: { readonly model: ShellModel }): ReactElement {
  const mode = model.app.route.mode
  if (shellAct.isReview(mode)) {
    return (
      <main className="workspace">
        <ReviewView />
      </main>
    )
  }
  if (!shellAct.isRead(mode)) {
    return (
      <main className="workspace">
        <BoardView docked={false} />
      </main>
    )
  }
  return <ReadStage model={model} />
}

function ReadStage({ model }: { readonly model: ShellModel }): ReactElement {
  const { app, feeds } = model
  const hasArt = Boolean(app.route.articleId)
  const showLib = model.isMobile ? !hasArt : app.side
  const showReader = !model.isMobile || hasArt
  const showDock = !model.isMobile && app.dock
  return (
    <main className="workspace">
      {showLib ? (
        <LibraryPane
          feeds={feeds.feeds}
          articles={feeds.articles}
          activeFeedId={app.prefs.feedId}
          activeArtId={app.route.articleId}
          query={feeds.query}
          loading={feeds.loading}
          syncErr={feeds.syncErr}
          now={Date.now()}
          onFeed={shellAct.setFeed}
          onQuery={shellAct.setQuery}
          onOpen={model.onPickArt}
          onRead={shellAct.toggleItemRead}
          onStar={shellAct.toggleItemStar}
        />
      ) : null}
      <div className="scrim" data-open={(model.isTablet && app.side) || undefined} onClick={shellAct.toggleSide} />
      {showReader ? <ReaderView onScrollDown={model.setScrollDown} /> : null}
      {showDock ? <BoardView docked /> : null}
    </main>
  )
}

function ShellPopovers({ model }: { readonly model: ShellModel }): ReactElement {
  const { app, feeds } = model
  return (
    <>
      {shellAct.isTypeOpen(app.panel) ? (
        <>
          <div className="pop-backdrop" onClick={shellAct.closePanel} />
          <TypePanel
            fontSize={app.prefs.fontSize}
            font={app.prefs.font}
            theme={app.prefs.theme}
            config={feeds.config}
            saving={feeds.saving}
            configErr={feeds.configErr}
            onSize={(fontSize) => {
              shellAct.setPrefs({ fontSize })
            }}
            onFont={(font) => {
              shellAct.setPrefs({ font })
            }}
            onTheme={(theme) => {
              shellAct.setPrefs({ theme })
            }}
            onConfig={(input) => {
              void shellAct.submitConfig(input)
            }}
          />
        </>
      ) : null}
      {model.keysOpen ? (
        <KeySheet
          onClose={() => {
            model.setKeysOpen(false)
          }}
        />
      ) : null}
      {app.undo ? <UndoPill label="Undo" onUndo={shellAct.runUndo} /> : null}
    </>
  )
}
