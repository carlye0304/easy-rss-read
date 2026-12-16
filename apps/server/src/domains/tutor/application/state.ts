import { randomUUID } from 'node:crypto'
import type {
  MemEditIn,
  StepEditIn,
  TopicMem,
  TutorBranch,
  TutorChip,
  TutorRole,
  TutorTurn,
} from '@easy-rss/shared'
import {
  applyEdit,
  compactTurns,
  emptyMem,
  mergeMem,
  needsCompact,
} from '@/domains/tutor/domain/memory'
import type { MemDelta } from '@/domains/tutor/domain/memory'
import {
  dropStepRow,
  insertBranchRow,
  listBranchRows,
  patchBranchRow,
  readBranchRow,
} from '@/domains/tutor/infrastructure/branch-rows'
import type { BranchPatch } from '@/domains/tutor/infrastructure/branch-rows'
import {
  compactTurnRows,
  insertTurnRow,
  listStepRows,
  listTurnRows,
  readMemRow,
  saveMemRow,
  saveSteps,
  updateStepRow,
} from '@/domains/tutor/infrastructure/tutor-rows'
import type { StepDraft, StepRow } from '@/domains/tutor/infrastructure/tutor-rows'
import { readUserMem, saveUserMem } from '@/domains/tutor/infrastructure/user-mem'
import type { UserMem } from '@/domains/tutor/infrastructure/user-mem'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

export type { StepDraft, StepRow, UserMem }

const TAG_MAX = 24
const SUM_MAX = 600
const SEP_SUM = '；'

export function ensureMem(boardId: string, topic: string, now: number): TopicMem {
  const existing = readMemRow(boardId)
  if (existing) {
    return existing
  }
  const fresh = emptyMem(boardId, topic, now)
  saveMemRow(fresh)
  return fresh
}

export function writeMem(mem: TopicMem): TopicMem {
  saveMemRow(mem)
  syncGlobalMem(mem, mem.updatedAt)
  return mem
}

export function patchMem(boardId: string, topic: string, edit: MemEditIn, now: number): TopicMem {
  const base = ensureMem(boardId, topic, now)
  const next = applyEdit(base, edit, now)
  saveMemRow(next)
  syncGlobalMem(next, now)
  return next
}

export function absorbDelta(boardId: string, topic: string, delta: MemDelta, now: number): TopicMem {
  const base = ensureMem(boardId, topic, now)
  const next = mergeMem(base, delta, now)
  saveMemRow(next)
  syncGlobalMem(next, now)
  return next
}

export function getSteps(boardId: string): StepRow[] {
  return listStepRows(boardId)
}

export function putSteps(drafts: readonly StepDraft[], now: number): void {
  saveSteps(drafts, now)
}

export function editStep(boardId: string, stepId: string, edit: StepEditIn, now: number): StepRow[] {
  const ok = updateStepRow(boardId, stepId, edit, now)
  if (!ok) {
    fail(ERR_CODE.NOT_FOUND, 'Study step not found', HTTP_STATUS.NOT_FOUND)
  }
  return listStepRows(boardId)
}

export function getTurns(boardId: string): TutorTurn[] {
  return listTurnRows(boardId)
}

export interface TurnDraft {
  readonly role: TutorRole
  readonly text: string
  readonly chips: readonly TutorChip[]
  readonly branchId?: string | null
}

export function appendTurn(boardId: string, draft: TurnDraft, now: number): TutorTurn {
  return insertTurnRow({
    id: randomUUID(),
    boardId,
    branchId: draft.branchId,
    role: draft.role,
    text: draft.text,
    chips: draft.chips,
    now,
  })
}

export function listBranches(boardId: string): TutorBranch[] {
  return listBranchRows(boardId)
}

export function getBranch(boardId: string, branchId: string): TutorBranch {
  const row = readBranchRow(boardId, branchId)
  if (!row) {
    fail(ERR_CODE.NOT_FOUND, 'Branch not found', HTTP_STATUS.NOT_FOUND)
  }
  return row
}

export function createBranch(input: {
  readonly boardId: string
  readonly title: string
  readonly why: string
  readonly anchorId: string | null
  readonly frameId: string | null
  readonly now: number
}): TutorBranch {
  return insertBranchRow({ id: randomUUID(), ...input })
}

export function updateBranch(
  boardId: string,
  branchId: string,
  patch: BranchPatch,
  now: number,
): TutorBranch {
  const ok = patchBranchRow(boardId, branchId, patch, now)
  if (!ok) {
    fail(ERR_CODE.NOT_FOUND, 'Branch not found', HTTP_STATUS.NOT_FOUND)
  }
  return getBranch(boardId, branchId)
}

export function dropArtStep(boardId: string, articleId: string): void {
  dropStepRow(boardId, articleId)
}

export function runCompact(
  boardId: string,
  topic: string,
  now: number,
  opts: { readonly force?: boolean; readonly summary?: string } = {},
): TopicMem {
  const mem = ensureMem(boardId, topic, now)
  const turns = listTurnRows(boardId)
  if (!opts.force && !needsCompact(turns)) {
    return mem
  }
  const out = compactTurns(turns, mem.summary, opts.summary, Boolean(opts.force))
  if (out.dropIds.length === 0 && !opts.summary) {
    return mem
  }
  compactTurnRows(boardId, out.dropIds)
  const next: TopicMem = {
    ...mem,
    summary: out.summary,
    compacted: mem.compacted + (out.count > 0 ? 1 : 0),
    updatedAt: now,
  }
  saveMemRow(next)
  syncGlobalMem(next, now)
  return next
}

export function readGlobalMem(): UserMem {
  return readUserMem()
}

// 把当前主题沉淀的关键认知同步进跨主题全局用户记忆，新开对话或新开主题自动延续
export function syncGlobalMem(mem: TopicMem, now: number): UserMem {
  const prev = readUserMem()
  const next: UserMem = {
    level: mem.level || prev.level,
    known: _mergeUnique(prev.known, mem.known),
    prefs: _mergeUnique(prev.prefs, mem.prefs),
    topics: _mergeUnique(prev.topics, [mem.topic]),
    summary: _joinSummary(prev.summary, mem.summary),
    updatedAt: now,
  }
  saveUserMem(next)
  return next
}

// 开启新对话：归档清空当前对话流，把核心脉络浓缩沉淀到长期记忆并自动延续
export function archiveAllTurns(
  boardId: string,
  topic: string,
  now: number,
  llmSummary?: string,
): TopicMem {
  const mem = ensureMem(boardId, topic, now)
  const turns = listTurnRows(boardId)
  const out = compactTurns(turns, mem.summary, llmSummary, true)
  const allIds = turns.map((turn) => turn.id)
  compactTurnRows(boardId, allIds)
  const next: TopicMem = {
    ...mem,
    summary: out.summary || mem.summary,
    compacted: mem.compacted + (allIds.length > 0 ? 1 : 0),
    updatedAt: now,
  }
  saveMemRow(next)
  syncGlobalMem(next, now)
  return next
}

function _mergeUnique(a: readonly string[], b: readonly string[]): string[] {
  const out = [...a]
  for (const item of b) {
    const clean = item.trim()
    if (clean && !out.includes(clean)) {
      out.push(clean)
    }
  }
  return out.slice(-TAG_MAX)
}

function _joinSummary(prev: string, extra: string): string {
  const parts = [prev.trim(), extra.trim()].filter(Boolean)
  const merged = [...new Set(parts)].join(SEP_SUM)
  return merged.length <= SUM_MAX ? merged : merged.slice(-SUM_MAX)
}
