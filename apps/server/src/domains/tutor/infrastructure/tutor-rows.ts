import {
  STEP_SRC,
  STEP_STAGE,
  TUTOR_PHASE,
  TUTOR_ROLE,
  prereqSchema,
  stepFocusSchema,
  tutorChipSchema,
} from '@easy-rss/shared'
import type { PrereqItem, StepFocus, StepSrc, StepStage, TopicMem, TutorChip, TutorRole, TutorTurn } from '@easy-rss/shared'
import { z } from 'zod'
import { db, withTx } from '@/infra/db'

export interface StepRow {
  readonly id: string
  readonly boardId: string
  readonly articleId: string
  readonly order: number
  readonly stage: StepStage
  readonly source: StepSrc
  readonly reason: string
  readonly focus: StepFocus[]
  readonly done: boolean
}

export interface StepDraft {
  readonly id: string
  readonly boardId: string
  readonly articleId: string
  readonly order: number
  readonly stage: StepStage
  readonly source: StepSrc
  readonly reason: string
  readonly focus: readonly StepFocus[]
}

export interface TurnIn {
  readonly id: string
  readonly boardId: string
  readonly branchId?: string | null
  readonly role: TutorRole
  readonly text: string
  readonly chips: readonly TutorChip[]
  readonly now: number
}

const READ_MEM_SQL = 'SELECT * FROM topic_memory WHERE board_id = ?'
const SAVE_MEM_SQL = `
INSERT INTO topic_memory (
  board_id, topic, goal, level, phase, known_json, gaps_json, prefs_json, prereqs_json, summary, compacted, next_hint, updated_at
) VALUES (
  @boardId, @topic, @goal, @level, @phase, @known, @gaps, @prefs, @prereqs, @summary, @compacted, @nextHint, @updatedAt
)
ON CONFLICT(board_id) DO UPDATE SET
  topic = excluded.topic, goal = excluded.goal, level = excluded.level, phase = excluded.phase,
  known_json = excluded.known_json, gaps_json = excluded.gaps_json, prefs_json = excluded.prefs_json,
  prereqs_json = excluded.prereqs_json, summary = excluded.summary, compacted = excluded.compacted,
  next_hint = excluded.next_hint, updated_at = excluded.updated_at`

const LIST_STEPS_SQL = 'SELECT * FROM study_steps WHERE board_id = ? ORDER BY step_order ASC, created_at ASC'
const UPSERT_STEP_SQL = `
INSERT INTO study_steps (
  id, board_id, article_id, step_order, stage, source, reason, focus_json, done, created_at, updated_at
) VALUES (
  @id, @boardId, @articleId, @order, @stage, @source, @reason, @focus, 0, @now, @now
)
ON CONFLICT(board_id, article_id) DO UPDATE SET
  step_order = excluded.step_order, stage = excluded.stage, reason = excluded.reason,
  focus_json = excluded.focus_json, updated_at = excluded.updated_at`
const PATCH_STEP_SQL = `
UPDATE study_steps SET
  done = COALESCE(@done, done),
  focus_json = COALESCE(@focus, focus_json),
  updated_at = @now
WHERE board_id = @boardId AND id = @id`

const LIST_TURNS_SQL = `
SELECT id, branch_id, role, text, chips_json, created_at FROM tutor_turns
WHERE board_id = ? AND compacted = 0 ORDER BY created_at ASC, rowid ASC`
const ADD_TURN_SQL = `
INSERT INTO tutor_turns (id, board_id, branch_id, role, text, chips_json, compacted, created_at)
VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
const COMPACT_SQL = `
UPDATE tutor_turns SET compacted = 1
WHERE board_id = ? AND id IN (SELECT value FROM json_each(?))`

const strListSchema = z.array(z.string())
const prereqsSchema = z.array(prereqSchema)
const chipsSchema = z.array(tutorChipSchema)
const focusListSchema = z.array(stepFocusSchema)

const memRowSchema = z.object({
  board_id: z.string(),
  topic: z.string(),
  goal: z.string(),
  level: z.string(),
  phase: z.nativeEnum(TUTOR_PHASE),
  known_json: z.string(),
  gaps_json: z.string(),
  prefs_json: z.string(),
  prereqs_json: z.string(),
  summary: z.string(),
  compacted: z.number().int(),
  next_hint: z.string(),
  updated_at: z.number().int(),
})

const stepDbSchema = z.object({
  id: z.string(),
  board_id: z.string(),
  article_id: z.string(),
  step_order: z.number().int(),
  stage: z.nativeEnum(STEP_STAGE),
  source: z.nativeEnum(STEP_SRC),
  reason: z.string(),
  focus_json: z.string(),
  done: z.number().int(),
})

const turnDbSchema = z.object({
  id: z.string(),
  branch_id: z.string().default(''),
  role: z.nativeEnum(TUTOR_ROLE),
  text: z.string(),
  chips_json: z.string(),
  created_at: z.number().int(),
})

type StepDbRow = z.infer<typeof stepDbSchema>
type TurnDbRow = z.infer<typeof turnDbSchema>

export function readMemRow(boardId: string): TopicMem | null {
  const parsed = memRowSchema.safeParse(db().prepare(READ_MEM_SQL).get(boardId))
  if (!parsed.success) {
    return null
  }
  const row = parsed.data
  return {
    boardId: row.board_id,
    topic: row.topic,
    goal: row.goal,
    level: row.level,
    phase: row.phase,
    known: _parseJson(row.known_json, strListSchema, []),
    gaps: _parseJson(row.gaps_json, strListSchema, []),
    prefs: _parseJson(row.prefs_json, strListSchema, []),
    prereqs: _parseJson<PrereqItem[]>(row.prereqs_json, prereqsSchema, []),
    summary: row.summary,
    compacted: row.compacted,
    nextHint: row.next_hint,
    updatedAt: row.updated_at,
  }
}

export function saveMemRow(mem: TopicMem): void {
  db().prepare(SAVE_MEM_SQL).run({
    boardId: mem.boardId,
    topic: mem.topic,
    goal: mem.goal,
    level: mem.level,
    phase: mem.phase,
    known: JSON.stringify(mem.known),
    gaps: JSON.stringify(mem.gaps),
    prefs: JSON.stringify(mem.prefs),
    prereqs: JSON.stringify(mem.prereqs),
    summary: mem.summary,
    compacted: mem.compacted,
    nextHint: mem.nextHint,
    updatedAt: mem.updatedAt,
  })
}

export function listStepRows(boardId: string): StepRow[] {
  const rows = z.array(stepDbSchema).parse(db().prepare(LIST_STEPS_SQL).all(boardId))
  return rows.map((row): StepRow => _toStepRow(row))
}

export function saveSteps(drafts: readonly StepDraft[], now: number): void {
  withTx(() => {
    const stmt = db().prepare(UPSERT_STEP_SQL)
    for (const item of drafts) {
      stmt.run({
        id: item.id,
        boardId: item.boardId,
        articleId: item.articleId,
        order: item.order,
        stage: item.stage,
        source: item.source,
        reason: item.reason,
        focus: JSON.stringify(item.focus),
        now,
      })
    }
  })
}

export function updateStepRow(
  boardId: string,
  id: string,
  edit: { readonly done?: boolean; readonly focus?: readonly StepFocus[] },
  now: number,
): boolean {
  const res = db().prepare(PATCH_STEP_SQL).run({
    boardId,
    id,
    done: _flagBit(edit.done),
    focus: edit.focus ? JSON.stringify(edit.focus) : null,
    now,
  })
  return res.changes > 0
}

export function listTurnRows(boardId: string): TutorTurn[] {
  const rows = z.array(turnDbSchema).parse(db().prepare(LIST_TURNS_SQL).all(boardId))
  return rows.map((row): TutorTurn => _toTurn(row))
}

export function insertTurnRow(input: TurnIn): TutorTurn {
  const brId = input.branchId ?? ''
  db()
    .prepare(ADD_TURN_SQL)
    .run(input.id, input.boardId, brId, input.role, input.text, JSON.stringify(input.chips), input.now)
  return {
    id: input.id,
    role: input.role,
    text: input.text,
    chips: [...input.chips],
    branchId: brId || null,
    createdAt: input.now,
  }
}

export function compactTurnRows(boardId: string, dropIds: readonly string[]): void {
  if (dropIds.length === 0) {
    return
  }
  db().prepare(COMPACT_SQL).run(boardId, JSON.stringify(dropIds))
}

function _toStepRow(row: StepDbRow): StepRow {
  return {
    id: row.id,
    boardId: row.board_id,
    articleId: row.article_id,
    order: row.step_order,
    stage: row.stage,
    source: row.source,
    reason: row.reason,
    focus: _parseJson<StepFocus[]>(row.focus_json, focusListSchema, []),
    done: row.done === 1,
  }
}

function _toTurn(row: TurnDbRow): TutorTurn {
  return {
    id: row.id,
    role: row.role,
    text: row.text,
    chips: _parseJson<TutorChip[]>(row.chips_json, chipsSchema, []),
    branchId: row.branch_id || null,
    createdAt: row.created_at,
  }
}

function _flagBit(value: boolean | undefined): number | null {
  if (value === undefined) {
    return null
  }
  return value ? 1 : 0
}

function _parseJson<T>(raw: string, schema: z.ZodType<T>, fallback: T): T {
  try {
    const parsed = schema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : fallback
  } catch {
    return fallback
  }
}
