import { BRANCH_STATE, EDGE_KIND, NODE_KIND, TUTOR_ACT, TUTOR_PHASE, TUTOR_ROLE } from '@easy-rss/shared'
import type {
  BranchIn,
  CanvasCheckIn,
  CanvasCheckOut,
  FoldIn,
  TutorAct,
  TutorBranch,
} from '@easy-rss/shared'
import { getBoard, layoutBoard } from '@/domains/boards/application/boards'
import { autoGroup } from '@/domains/boards/application/groups'
import { addEdge } from '@/domains/boards/application/moves'
import { addNode, editNode } from '@/domains/boards/application/nodes'
import { inspectCanvas, summarizeTurns } from '@/domains/tutor/application/engine'
import {
  absorbDelta,
  appendTurn,
  createBranch,
  ensureMem,
  getBranch,
  getTurns,
  updateBranch,
  writeMem,
} from '@/domains/tutor/application/state'
import { openBoard } from '@/flows/boards'

export interface CmdResult {
  readonly act: TutorAct
  readonly branchId?: string | null
  readonly silent: boolean
  readonly reply?: string
}

const BR_CMD_RE = /^(?:深入学|深入研究|补一下|补前置|进入支线|下钻)[:：\s]*(.{2,40})$/
const CARD_CMD_RE = /^(?:加卡片|记一下|标注|新增节点|加标注)[:：\s]*(.{1,160})$/
const STATE_CMD_RE = /(?:状态图|闭环|连成环|加连线|连起来)/
const GROUP_CMD_RE = /(?:整理画布|整理脑图|自动分组|理顺脑图)/
const FOLD_CMD_RE = /^(?:回到主线|折叠支线|收起支线|沉淀回主线)$/
const NOTE_CAP = 180
const LABEL_CAP = 16
const CYCLE_MIN = 2
const CYCLE_TAKE = 3
const FALLBACK_TAKE = 2
const TAG_BLUE = 'blue'
const TAG_AMBER = 'amber'
const EMPTY_STR = ''
const SEP_DOT = ' · '
const SEP_SEMI = '；'
const PROM_PREFIX = '↗ 独立主题'
const REF_CHIP_FOLD = '__FOLD_BR__'
const REF_CHIP_PROM = '__PROM_BR__'
const CHIP_FOLD_ID = 'br-fold'
const CHIP_PROM_ID = 'br-prom'
const CHIP_FOLD_LBL = '沉淀回主线'
const CHIP_PROM_LBL = '升格独立主题'
const GROUP_DONE_LBL = '已按资料归组整理画布'
const CYCLE_DONE_LBL = '已连成状态闭环'
const CYCLE_NEED_LBL = '画布需至少两张卡片'

// 从主线下钻进入子分支：在父画布建可折叠支线框并用关系边挂到触发节点，携带主线意图开启支线对话
export function startBranch(boardId: string, input: BranchIn, now: number): TutorBranch {
  const view = getBoard(boardId)
  const mem = ensureMem(boardId, view.board.name, now)
  const why = input.why?.trim() || `围绕「${mem.topic}」补齐底层支撑`
  const anchorId = input.anchorId ?? _pickAnchor(view.nodes)
  const frame = addNode(
    boardId,
    {
      kind: NODE_KIND.TOPIC,
      text: input.title,
      summary: why,
      anchor: null,
      sourceId: null,
      title: input.title,
      color: EMPTY_STR,
      cardTitle: input.title,
      note: why,
      tagColor: TAG_BLUE,
      isFrame: true,
      x: 0,
      y: 0,
    },
    now,
  ).node
  if (anchorId && anchorId !== frame.id) {
    addEdge(boardId, { from: anchorId, to: frame.id, kind: EDGE_KIND.RELATION }, now)
  }
  layoutBoard(boardId, now)
  const branch = createBranch({
    boardId,
    title: input.title,
    why,
    anchorId,
    frameId: frame.id,
    now,
  })
  const intro = `已切入支线「${input.title}」（目标：${why}）。我会贴着「${mem.topic}」的视角来讲，随时可以直接聊或沉淀回主线。`
  appendTurn(boardId, { role: TUTOR_ROLE.TUTOR, text: intro, chips: _branchChips(), branchId: branch.id }, now)
  return branch
}

// 支线沉淀回主线：浓缩结论同步给父主题记忆与全局掌握度，并将父画布上的支线框一键折叠为汇总卡
export async function foldBranch(boardId: string, branchId: string, input: FoldIn, now: number): Promise<TutorBranch> {
  const board = getBoard(boardId).board
  const mem = ensureMem(boardId, board.name, now)
  const branch = getBranch(boardId, branchId)
  const brTurns = getTurns(boardId).filter((turn) => turn.branchId === branchId)
  const summary = await _distillBranch(mem, branch, brTurns, input.summary)
  const next = updateBranch(boardId, branchId, { summary, status: BRANCH_STATE.FOLDED }, now)
  absorbDelta(boardId, mem.topic, { addKnown: [branch.title], nextHint: summary }, now)
  const fresh = ensureMem(boardId, mem.topic, now)
  const tagNote = `[支线沉淀 · ${branch.title}] ${summary}`
  writeMem({
    ...fresh,
    summary: fresh.summary ? `${fresh.summary}${SEP_SEMI}${tagNote}` : tagNote,
    updatedAt: now,
  })
  if (branch.frameId) {
    _collapseFrame(boardId, branch.frameId, summary, now)
  }
  return next
}

// 支线升格为独立主题：书架新建独立主题并继承支线沉淀，父画布原卡片转为跨主题引用标记
export async function promoteBranch(boardId: string, branchId: string, now: number): Promise<TutorBranch> {
  const folded = await foldBranch(boardId, branchId, {}, now)
  const parentMem = ensureMem(boardId, getBoard(boardId).board.name, now)
  const child = openBoard({ name: folded.title }, now)
  const base = ensureMem(child.id, folded.title, now)
  writeMem({
    ...base,
    goal: folded.why,
    level: parentMem.level,
    phase: TUTOR_PHASE.STUDY,
    known: [...new Set([...base.known, ...parentMem.known])],
    prefs: [...new Set([...base.prefs, ...parentMem.prefs])],
    summary: folded.summary,
    updatedAt: now,
  })
  const promoted = updateBranch(boardId, branchId, { status: BRANCH_STATE.PROMOTED, targetId: child.id }, now)
  if (folded.frameId) {
    _collapseFrame(boardId, folded.frameId, `${PROM_PREFIX}${SEP_DOT}${folded.summary}`, now)
  }
  return promoted
}

// 识别并执行画布/支线自由操作指令（支持独立标注、循环状态图关系边、折叠支线，不限制图型）
export async function tryCanvasCmd(
  boardId: string,
  text: string,
  branchId: string | undefined,
  now: number,
): Promise<CmdResult | null> {
  const clean = text.trim()
  return (await _tryBranchCmd(boardId, clean, branchId, now)) ?? _tryDrawCmd(boardId, clean, branchId, now)
}

export async function verifyCanvas(_boardId: string, input: CanvasCheckIn): Promise<CanvasCheckOut> {
  return inspectCanvas(input.imageData, input.note)
}

async function _tryBranchCmd(
  boardId: string,
  clean: string,
  branchId: string | undefined,
  now: number,
): Promise<CmdResult | null> {
  const brHit = BR_CMD_RE.exec(clean)?.[1]?.trim()
  if (brHit) {
    const br = startBranch(boardId, { title: brHit }, now)
    return {
      act: { kind: TUTOR_ACT.BRANCH, label: `进入支线 · ${br.title}`, nodeIds: br.frameId ? [br.frameId] : [] },
      branchId: br.id,
      silent: false,
    }
  }
  if (!branchId || !FOLD_CMD_RE.test(clean)) {
    return null
  }
  const br = await foldBranch(boardId, branchId, {}, now)
  return {
    act: { kind: TUTOR_ACT.BRANCH, label: `已沉淀回主线 · ${br.title}`, nodeIds: br.frameId ? [br.frameId] : [] },
    branchId: null,
    silent: true,
  }
}

function _tryDrawCmd(boardId: string, clean: string, branchId: string | undefined, now: number): CmdResult | null {
  const cardHit = CARD_CMD_RE.exec(clean)?.[1]?.trim()
  if (cardHit) {
    return _addFreeCard(boardId, cardHit, branchId, now)
  }
  if (STATE_CMD_RE.test(clean)) {
    return _linkCycle(boardId, now)
  }
  if (GROUP_CMD_RE.test(clean)) {
    autoGroup(boardId, now)
    return { act: { kind: TUTOR_ACT.CANVAS, label: GROUP_DONE_LBL, nodeIds: [] }, silent: true }
  }
  return null
}

function _addFreeCard(boardId: string, text: string, branchId: string | undefined, now: number): CmdResult {
  const parentId = branchId ? _branchFrame(boardId, branchId) : undefined
  const saved = addNode(
    boardId,
    {
      kind: NODE_KIND.TOPIC,
      text,
      summary: EMPTY_STR,
      anchor: null,
      sourceId: null,
      title: text,
      color: EMPTY_STR,
      cardTitle: text,
      tagColor: TAG_AMBER,
      parentId,
      x: 0,
      y: 0,
    },
    now,
  ).node
  layoutBoard(boardId, now)
  return {
    act: { kind: TUTOR_ACT.CANVAS, label: `已添卡片 · ${text.slice(0, LABEL_CAP)}`, nodeIds: [saved.id] },
    silent: true,
  }
}

function _linkCycle(boardId: string, now: number): CmdResult {
  const roots = getBoard(boardId).nodes.filter((item) => item.parentId === null)
  const pool = roots.length >= CYCLE_MIN ? roots : getBoard(boardId).nodes
  const ids: string[] = []
  if (pool.length >= CYCLE_MIN) {
    const tail = pool.slice(-CYCLE_TAKE)
    for (let idx = 0; idx < tail.length; idx += 1) {
      const from = tail[idx]
      const to = tail[(idx + 1) % tail.length]
      if (from && to && from.id !== to.id) {
        addEdge(boardId, { from: from.id, to: to.id, kind: EDGE_KIND.RELATION }, now)
        ids.push(from.id)
      }
    }
  }
  return {
    act: { kind: TUTOR_ACT.CANVAS, label: ids.length > 0 ? CYCLE_DONE_LBL : CYCLE_NEED_LBL, nodeIds: ids },
    silent: true,
  }
}

async function _distillBranch(
  mem: ReturnType<typeof ensureMem>,
  branch: TutorBranch,
  turns: ReturnType<typeof getTurns>,
  manual: string | undefined,
): Promise<string> {
  if (manual?.trim()) {
    return manual.trim().slice(0, NOTE_CAP)
  }
  const check = await summarizeTurns(mem, turns, true)
  if (check.summary?.trim()) {
    return check.summary.trim().slice(0, NOTE_CAP)
  }
  const userLines = turns.filter((item) => item.role === TUTOR_ROLE.USER).map((item) => item.text.trim())
  const fallback = userLines.slice(-FALLBACK_TAKE).join(SEP_SEMI) || `已完成「${branch.title}」核心机制梳理`
  return fallback.slice(0, NOTE_CAP)
}

function _collapseFrame(boardId: string, frameId: string, note: string, now: number): void {
  try {
    editNode(boardId, frameId, { collapsed: true, note: note.slice(0, NOTE_CAP), summary: note.slice(0, NOTE_CAP) }, now)
  } catch {
    // 卡片已被用户手动移除时跳过
  }
}

function _branchFrame(boardId: string, branchId: string): string | undefined {
  try {
    return getBranch(boardId, branchId).frameId ?? undefined
  } catch {
    return undefined
  }
}

function _pickAnchor(nodes: readonly { readonly id: string; readonly parentId: string | null }[]): string | null {
  return nodes.find((item) => item.parentId === null)?.id ?? nodes[0]?.id ?? null
}

function _branchChips(): { readonly id: string; readonly label: string; readonly value: string }[] {
  return [
    { id: CHIP_FOLD_ID, label: CHIP_FOLD_LBL, value: REF_CHIP_FOLD },
    { id: CHIP_PROM_ID, label: CHIP_PROM_LBL, value: REF_CHIP_PROM },
  ]
}
