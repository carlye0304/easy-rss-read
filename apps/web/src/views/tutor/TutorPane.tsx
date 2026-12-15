import { useEffect } from 'react'
import type { ReactElement } from 'react'
import { TUTOR_ROLE } from '@easy-rss/shared'
import type { StudyStep, TutorBranch, TutorTurn } from '@easy-rss/shared'
import { AgentStream } from '@/components/tutor/AgentStream'
import { CommandPill } from '@/components/tutor/CommandPill'
import { LearnStrip } from '@/components/tutor/LearnStrip'
import { openStudio, useApp } from '@/store/app-store'
import { useBoard } from '@/store/board-store'
import {
  PILL_MODE,
  askTutor,
  beginTopic,
  closeReply,
  foldActiveBr,
  loadTutor,
  openFocus,
  promActiveBr,
  selectBranch,
  setPillMode,
  startFreshChat,
  useTutor,
} from '@/store/tutor-store'
import '@/styles/tutor.css'

export function ShelfLearnStrip(): ReactElement {
  const tutor = useTutor()
  return <LearnStrip busy={tutor.busy} onStart={(topic) => { void beginTopic(topic) }} />
}

export function TutorBriefStage(): ReactElement | null {
  const app = useApp()
  const board = useBoard()
  const tutor = useTutor()
  const bid = app.route.boardId ?? board.view?.board.id ?? tutor.view?.boardId ?? null
  _useBoardTutor(bid)

  if (!tutor.view || !bid) {
    return null
  }
  const turns = _scopedTurns(tutor.view.turns, tutor.activeBrId)
  return (
    <AgentStream
      topic={tutor.view.memory.topic}
      turns={turns}
      branches={tutor.view.branches}
      activeBrId={tutor.activeBrId}
      activeStep={_pickActive(tutor.view.steps, null)}
      busy={tutor.busy}
      fullPage
      onSend={(text) => { void askTutor(bid, text, null) }}
      onNewChat={() => { void startFreshChat(bid) }}
      onPickBr={selectBranch}
      onJumpBoard={(nextId) => { openStudio(nextId, null) }}
      onOpenStep={openFocus}
    />
  )
}

export function TutorIslandHost(): ReactElement | null {
  const app = useApp()
  const board = useBoard()
  const tutor = useTutor()
  const bid = _resolveBid(app.route.boardId, board.view?.board.id, board.board?.id)
  _useBoardTutor(bid)

  if (!bid) {
    return null
  }
  const view = tutor.view
  const topic = _topicOf(view?.memory.topic, board.view?.board.name, board.board?.name)
  const meta = _pillMeta(view, tutor.activeBrId, app.route.articleId)
  if (tutor.pillMode === PILL_MODE.HISTORY && view) {
    return (
      <HistorySheet
        bid={bid}
        topic={topic}
        artId={app.route.articleId}
        turns={meta.scoped}
        branches={view.branches}
        activeBrId={tutor.activeBrId}
        activeStep={meta.activeStep}
        busy={tutor.busy}
      />
    )
  }
  return (
    <CommandPill
      topic={topic}
      open={tutor.pillMode === PILL_MODE.PILL}
      busy={tutor.busy}
      replyOpen={tutor.replyOpen}
      latestTurn={meta.latestTurn}
      activeStep={meta.activeStep}
      activeBr={meta.activeBr}
      actNote={tutor.actNote}
      hasHistory={meta.scoped.length > 0}
      onOpen={() => { setPillMode(PILL_MODE.PILL) }}
      onExpand={() => { setPillMode(PILL_MODE.HISTORY) }}
      onCloseReply={closeReply}
      onSend={(text) => { void askTutor(bid, text, app.route.articleId) }}
      onFoldBr={(brId) => { void foldActiveBr(bid, brId) }}
      onPromBr={(brId) => { void promActiveBr(bid, brId) }}
      onOpenStep={openFocus}
    />
  )
}

interface PillMeta {
  readonly scoped: TutorTurn[]
  readonly latestTurn: TutorTurn | null
  readonly activeStep: StudyStep | null
  readonly activeBr: TutorBranch | null
}

function _pillMeta(
  view: ReturnType<typeof useTutor>['view'],
  branchId: string | null,
  artId: string | null,
): PillMeta {
  if (!view) {
    return { scoped: [], latestTurn: null, activeStep: null, activeBr: null }
  }
  const scoped = _scopedTurns(view.turns, branchId)
  return {
    scoped,
    latestTurn: _latestTutor(scoped),
    activeStep: _pickActive(view.steps, artId),
    activeBr: _findBranch(view.branches, branchId),
  }
}

function HistorySheet(props: {
  readonly bid: string
  readonly topic: string
  readonly artId: string | null
  readonly turns: readonly TutorTurn[]
  readonly branches: readonly TutorBranch[]
  readonly activeBrId: string | null
  readonly activeStep: StudyStep | null
  readonly busy: boolean
}): ReactElement {
  return (
    <>
      <div className="island-veil" onClick={() => { setPillMode(PILL_MODE.PILL) }} />
      <AgentStream
        topic={props.topic}
        turns={props.turns}
        branches={props.branches}
        activeBrId={props.activeBrId}
        activeStep={props.activeStep}
        busy={props.busy}
        fullPage={false}
        onSend={(text) => { void askTutor(props.bid, text, props.artId) }}
        onNewChat={() => { void startFreshChat(props.bid) }}
        onPickBr={selectBranch}
        onJumpBoard={(nextId) => {
          setPillMode(PILL_MODE.ORB)
          openStudio(nextId, null)
        }}
        onOpenStep={openFocus}
        onClose={() => { setPillMode(PILL_MODE.PILL) }}
      />
    </>
  )
}

function _topicOf(memTopic?: string, viewName?: string, boardName?: string): string {
  return memTopic || viewName || boardName || ''
}

function _resolveBid(routeId: string | null, viewId?: string, boardId?: string): string | null {
  return routeId ?? viewId ?? boardId ?? null
}

function _scopedTurns(turns: readonly TutorTurn[], branchId: string | null): TutorTurn[] {
  return turns.filter((turn) => (turn.branchId ?? null) === branchId)
}

function _latestTutor(turns: readonly TutorTurn[]): TutorTurn | null {
  for (let idx = turns.length - 1; idx >= 0; idx -= 1) {
    const turn = turns[idx]
    if (turn?.role === TUTOR_ROLE.TUTOR) {
      return turn
    }
  }
  return null
}

function _findBranch(branches: readonly TutorBranch[], id: string | null): TutorBranch | null {
  if (!id) {
    return null
  }
  return branches.find((item) => item.id === id) ?? null
}

function _pickActive(steps: readonly StudyStep[], readingId: string | null): StudyStep | null {
  const next = steps.find((item) => !item.done) ?? steps[steps.length - 1] ?? null
  if (!next || next.articleId === readingId) {
    return null
  }
  return next
}

function _useBoardTutor(boardId: string | null): void {
  const curId = useTutor().view?.boardId ?? null
  useEffect(() => {
    if (boardId && curId !== boardId) {
      void loadTutor(boardId)
    }
  }, [boardId, curId])
}
