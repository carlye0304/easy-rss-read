import { BRANCH_STATE, TUTOR_ACT, TUTOR_PHASE, TUTOR_ROLE } from '@easy-rss/shared'
import type {
  BranchIn, CanvasCheckIn, CanvasCheckOut, FoldIn, MemEditIn, StepEditIn, TopicMem,
  TutorAct, TutorChatIn, TutorPlanIn, TutorSig, TutorStartIn, TutorView,
} from '@easy-rss/shared'
import { recentWords } from '@/domains/ai/application/text'
import { getBoard } from '@/domains/boards/application/boards'
import { readStats } from '@/domains/cards/application/cards'
import { getArticle } from '@/domains/feeds/application/articles'
import {
  buildClarify,
  buildNextChips,
  buildReply,
  extractMemFacts,
  isAiReady,
  summarizeTurns,
} from '@/domains/tutor/application/engine'
import {
  absorbDelta,
  appendTurn,
  archiveAllTurns,
  editStep,
  ensureMem,
  getBranch,
  getSteps,
  getTurns,
  listBranches,
  patchMem,
  readGlobalMem,
  runCompact,
  writeMem,
} from '@/domains/tutor/application/state'
import { boardIdOf, openBoard } from '@/flows/boards'
import { curatePlan, guideNextStep, hydrateSteps } from '@/flows/tutor-curate'
import { foldBranch, promoteBranch, startBranch, tryCanvasCmd, verifyCanvas } from '@/flows/tutor-ops'

export interface ViewMeta {
  readonly branchId?: string | null
  readonly lastAct?: TutorAct | null
}

const WORD_SIGNAL_MAX = 8
const HIST_SEND_MAX = 6
const CURATE_CMD = '__CURATE__'
const NEXT_CMD = '__NEXT__'
const FOLD_CMD = '__FOLD_BR__'
const PROM_CMD = '__PROM_BR__'
const SEP_CUE = '、'
const CARRY_BASE = '之前的学习脉络我都记着。'
const GUIDE_PLAN_LBL = '已备好精选阅读'
const GUIDE_NEXT_LBL = '已拉取下一篇'

export function getTutorView(rawBoardId: string, now: number, meta: ViewMeta = {}): TutorView {
  const boardId = boardIdOf(rawBoardId, now)
  const view = getBoard(boardId)
  const mem = ensureMem(boardId, view.board.name, now)
  const stepRows = getSteps(boardId)
  const branches = listBranches(boardId)
  const activeBrId = meta.branchId !== undefined
    ? meta.branchId
    : (branches.find((item) => item.status === BRANCH_STATE.ACTIVE)?.id ?? null)
  return {
    boardId,
    memory: mem,
    steps: hydrateSteps(stepRows),
    turns: getTurns(boardId),
    branches,
    activeBrId,
    lastAct: meta.lastAct ?? null,
    signals: _buildSignals(view.nodes.length, stepRows, now),
    llmReady: isAiReady(),
  }
}

export async function startTopic(input: TutorStartIn, now: number): Promise<TutorView> {
  const boardId = input.boardId ? boardIdOf(input.boardId, now) : openBoard({ name: input.topic }, now).id
  const base = ensureMem(boardId, input.topic, now)
  const globalMem = readGlobalMem()
  const pack = await buildClarify(input.topic)
  const knownSet = new Set([...base.known, ...globalMem.known])
  const prereqs = pack.prereqs.map((item) => ({ ...item, known: item.known || knownSet.has(item.label) }))
  writeMem({
    ...base,
    topic: input.topic,
    level: base.level || globalMem.level,
    prefs: [...new Set([...base.prefs, ...globalMem.prefs])],
    known: [...knownSet],
    phase: TUTOR_PHASE.CLARIFY,
    prereqs,
    gaps: prereqs.filter((item) => !item.known).map((item) => item.label),
    updatedAt: now,
  })
  const text = _greetWithCarry(pack.reply, globalMem.level, globalMem.prefs)
  appendTurn(boardId, { role: TUTOR_ROLE.TUTOR, text, chips: pack.chips }, now)
  return getTutorView(boardId, now)
}

export async function chatTutor(rawBoardId: string, input: TutorChatIn, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  const quick = await _runSpecialCmd(boardId, input, now)
  if (quick) {
    return quick
  }
  const cmd = await tryCanvasCmd(boardId, input.text, input.branchId, now)
  if (!cmd) {
    return _runDialogue(boardId, input, now)
  }
  if (!cmd.silent && cmd.reply) {
    appendTurn(boardId, { role: TUTOR_ROLE.TUTOR, text: cmd.reply, chips: [], branchId: cmd.branchId }, now)
  }
  return getTutorView(boardId, now, { branchId: cmd.branchId, lastAct: cmd.act })
}

export async function planTopic(rawBoardId: string, input: TutorPlanIn, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  await curatePlan(boardId, input, now)
  return getTutorView(boardId, now, { lastAct: { kind: TUTOR_ACT.GUIDE, label: GUIDE_PLAN_LBL, nodeIds: [] } })
}

export async function nextTopicStep(rawBoardId: string, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  await guideNextStep(boardId, now)
  return getTutorView(boardId, now, { lastAct: { kind: TUTOR_ACT.GUIDE, label: GUIDE_NEXT_LBL, nodeIds: [] } })
}

export function editTutorMem(rawBoardId: string, edit: MemEditIn, now: number): TutorView {
  const boardId = boardIdOf(rawBoardId, now)
  patchMem(boardId, getBoard(boardId).board.name, edit, now)
  return getTutorView(boardId, now)
}

export function toggleTutorStep(rawBoardId: string, stepId: string, edit: StepEditIn, now: number): TutorView {
  const boardId = boardIdOf(rawBoardId, now)
  const board = getBoard(boardId).board
  const hit = editStep(boardId, stepId, edit, now).find((item) => item.id === stepId)
  if (hit && edit.done) {
    const title = _artTitle(hit.articleId)
    absorbDelta(boardId, board.name, { addKnown: title ? [title] : [] }, now)
  }
  return getTutorView(boardId, now)
}

export async function compactTutor(rawBoardId: string, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  await _maybeCompact(boardId, ensureMem(boardId, getBoard(boardId).board.name, now), now, true)
  return getTutorView(boardId, now)
}

export async function resetTutorChat(rawBoardId: string, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  const board = getBoard(boardId).board
  const cur = ensureMem(boardId, board.name, now)
  const check = await summarizeTurns(cur, getTurns(boardId), true)
  const next = archiveAllTurns(boardId, board.name, now, check.summary)
  const steps = getSteps(boardId)
  const active = steps.find((item) => !item.done)
  const greeting = _freshGreeting(next, active ? _artTitle(active.articleId) : '')
  appendTurn(boardId, { role: TUTOR_ROLE.TUTOR, text: greeting, chips: buildNextChips(next, steps.length > 0) }, now)
  return getTutorView(boardId, now, { branchId: null })
}

export function openTopicBranch(rawBoardId: string, input: BranchIn, now: number): TutorView {
  const boardId = boardIdOf(rawBoardId, now)
  const br = startBranch(boardId, input, now)
  return getTutorView(boardId, now, {
    branchId: br.id,
    lastAct: { kind: TUTOR_ACT.BRANCH, label: `进入支线 · ${br.title}`, nodeIds: br.frameId ? [br.frameId] : [] },
  })
}

export async function foldTopicBranch(rawBoardId: string, branchId: string, input: FoldIn, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  const br = await foldBranch(boardId, branchId, input, now)
  return getTutorView(boardId, now, {
    branchId: null,
    lastAct: { kind: TUTOR_ACT.BRANCH, label: `已沉淀回主线 · ${br.title}`, nodeIds: br.frameId ? [br.frameId] : [] },
  })
}

export async function promTopicBranch(rawBoardId: string, branchId: string, now: number): Promise<TutorView> {
  const boardId = boardIdOf(rawBoardId, now)
  const br = await promoteBranch(boardId, branchId, now)
  return getTutorView(boardId, now, {
    branchId: null,
    lastAct: { kind: TUTOR_ACT.BRANCH, label: `已升格主题 · ${br.title}`, nodeIds: br.frameId ? [br.frameId] : [] },
  })
}

export async function checkCanvas(rawBoardId: string, input: CanvasCheckIn, now: number): Promise<CanvasCheckOut> {
  return verifyCanvas(boardIdOf(rawBoardId, now), input)
}

async function _runSpecialCmd(boardId: string, input: TutorChatIn, now: number): Promise<TutorView | null> {
  if (input.text === CURATE_CMD) {
    await curatePlan(boardId, {}, now)
    return getTutorView(boardId, now, { lastAct: { kind: TUTOR_ACT.GUIDE, label: GUIDE_PLAN_LBL, nodeIds: [] } })
  }
  if (input.text === NEXT_CMD) {
    await guideNextStep(boardId, now)
    return getTutorView(boardId, now, { lastAct: { kind: TUTOR_ACT.GUIDE, label: GUIDE_NEXT_LBL, nodeIds: [] } })
  }
  if (input.text === FOLD_CMD && input.branchId) {
    return foldTopicBranch(boardId, input.branchId, {}, now)
  }
  if (input.text === PROM_CMD && input.branchId) {
    return promTopicBranch(boardId, input.branchId, now)
  }
  return null
}

async function _runDialogue(boardId: string, input: TutorChatIn, now: number): Promise<TutorView> {
  const board = getBoard(boardId)
  const brId = input.branchId ?? null
  appendTurn(boardId, { role: TUTOR_ROLE.USER, text: input.text, chips: [], branchId: brId }, now)
  let mem = absorbDelta(boardId, board.board.name, extractMemFacts(input.text), now)
  const scoped = getTurns(boardId).filter((turn) => (turn.branchId ?? null) === brId)
  const out = await buildReply({
    mem: _branchMem(boardId, mem, brId),
    sig: _buildSignals(board.nodes.length, getSteps(boardId), now),
    turns: scoped.slice(-HIST_SEND_MAX),
    article: _artContext(input.articleId),
    text: input.text,
  })
  if (out.delta) {
    mem = absorbDelta(boardId, mem.topic, out.delta, now)
  }
  appendTurn(boardId, { role: TUTOR_ROLE.TUTOR, text: out.reply, chips: out.chips, branchId: brId }, now)
  await _maybeCompact(boardId, mem, now, false)
  return getTutorView(boardId, now, { branchId: brId })
}

function _branchMem(boardId: string, mem: TopicMem, branchId: string | null): TopicMem {
  if (!branchId) {
    return mem
  }
  try {
    const br = getBranch(boardId, branchId)
    return { ...mem, topic: `${mem.topic} / ${br.title}`, goal: br.why || mem.goal }
  } catch {
    return mem
  }
}

async function _maybeCompact(boardId: string, mem: TopicMem, now: number, force: boolean): Promise<void> {
  const check = await summarizeTurns(mem, getTurns(boardId), force)
  if (check.run) {
    runCompact(boardId, mem.topic, now, { force, summary: check.summary })
  }
}

function _buildSignals(nodeCount: number, steps: readonly { readonly done: boolean }[], now: number): TutorSig {
  return {
    words: recentWords(WORD_SIGNAL_MAX),
    nodes: nodeCount,
    cards: readStats(now, null).total,
    doneSteps: steps.filter((item) => item.done).length,
    totalSteps: steps.length,
  }
}

function _artContext(articleId: string | undefined): string | undefined {
  if (!articleId) {
    return undefined
  }
  try {
    const full = getArticle(articleId)
    return `${full.article.title}\n${full.article.summary}`
  } catch {
    return undefined
  }
}

function _greetWithCarry(reply: string, level: string, prefs: readonly string[]): string {
  const cues = [level, prefs[0]].filter(Boolean)
  return cues.length > 0 ? `接着你平时的节奏来（${cues.join(SEP_CUE)}）。${reply}` : reply
}

function _freshGreeting(mem: TopicMem, activeTitle: string): string {
  const cues = [mem.level, mem.prefs[0], mem.known[0] ? `已掌握 ${mem.known[0]}` : ''].filter(Boolean)
  const carry = cues.length > 0 ? `之前的背景我都记着（${cues.join(SEP_CUE)}）。` : CARRY_BASE
  if (activeTitle) {
    return `新对话已开始，${carry}当前正在看《${activeTitle}》，想继续深挖这篇，还是直接进入下一站？`
  }
  return `新对话已开始，${carry}围绕「${mem.topic}」随时直接聊。`
}

function _artTitle(articleId: string): string {
  try {
    return getArticle(articleId).article.title
  } catch {
    return ''
  }
}
