import { BRANCH_STATE } from '@easy-rss/shared'
import type { BranchState, TutorBranch } from '@easy-rss/shared'
import { z } from 'zod'
import { db } from '@/infra/db'

export interface BranchDraft {
  readonly id: string
  readonly boardId: string
  readonly title: string
  readonly why: string
  readonly anchorId: string | null
  readonly frameId: string | null
  readonly now: number
}

export interface BranchPatch {
  readonly summary?: string
  readonly status?: BranchState
  readonly targetId?: string | null
}

const LIST_SQL = 'SELECT * FROM tutor_branches WHERE board_id = ? ORDER BY updated_at DESC'
const GET_SQL = 'SELECT * FROM tutor_branches WHERE board_id = ? AND id = ?'
const INSERT_SQL = `
INSERT INTO tutor_branches (
  id, board_id, title, why, anchor_id, frame_id, target_id, summary, status, created_at, updated_at
) VALUES (
  @id, @boardId, @title, @why, @anchorId, @frameId, NULL, '', 'active', @now, @now
)`
const PATCH_SQL = `
UPDATE tutor_branches SET
  summary = COALESCE(@summary, summary),
  status = COALESCE(@status, status),
  target_id = COALESCE(@targetId, target_id),
  updated_at = @now
WHERE board_id = @boardId AND id = @id`
const DROP_STEP_SQL = 'DELETE FROM study_steps WHERE board_id = ? AND article_id = ?'

const rowSchema = z.object({
  id: z.string(),
  board_id: z.string(),
  title: z.string(),
  why: z.string(),
  anchor_id: z.string().nullable(),
  frame_id: z.string().nullable(),
  target_id: z.string().nullable(),
  summary: z.string(),
  status: z.nativeEnum(BRANCH_STATE),
  updated_at: z.number().int(),
})

type BranchDbRow = z.infer<typeof rowSchema>

export function listBranchRows(boardId: string): TutorBranch[] {
  const rows = z.array(rowSchema).parse(db().prepare(LIST_SQL).all(boardId))
  return rows.map(_toBranch)
}

export function readBranchRow(boardId: string, branchId: string): TutorBranch | null {
  const parsed = rowSchema.safeParse(db().prepare(GET_SQL).get(boardId, branchId))
  return parsed.success ? _toBranch(parsed.data) : null
}

export function insertBranchRow(input: BranchDraft): TutorBranch {
  db().prepare(INSERT_SQL).run(input)
  return {
    id: input.id,
    boardId: input.boardId,
    title: input.title,
    why: input.why,
    anchorId: input.anchorId,
    frameId: input.frameId,
    targetId: null,
    summary: '',
    status: BRANCH_STATE.ACTIVE,
    updatedAt: input.now,
  }
}

export function patchBranchRow(
  boardId: string,
  branchId: string,
  patch: BranchPatch,
  now: number,
): boolean {
  const res = db().prepare(PATCH_SQL).run({
    boardId,
    id: branchId,
    summary: patch.summary ?? null,
    status: patch.status ?? null,
    targetId: patch.targetId ?? null,
    now,
  })
  return res.changes > 0
}

export function dropStepRow(boardId: string, articleId: string): void {
  db().prepare(DROP_STEP_SQL).run(boardId, articleId)
}

function _toBranch(row: BranchDbRow): TutorBranch {
  return {
    id: row.id,
    boardId: row.board_id,
    title: row.title,
    why: row.why,
    anchorId: row.anchor_id,
    frameId: row.frame_id,
    targetId: row.target_id,
    summary: row.summary,
    status: row.status,
    updatedAt: row.updated_at,
  }
}
