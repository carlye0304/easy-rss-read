import { z } from 'zod'
import { BRANCH_STATE, STEP_SRC, STEP_STAGE, TUTOR_ACT, TUTOR_PHASE, TUTOR_ROLE } from './domain/enums'

const ID_MAX = 160
const TOPIC_MAX = 120
const TEXT_MAX = 2000
const SHORT_MAX = 160
const TAG_MAX = 80
const TAGS_MAX = 40
const CHIPS_MAX = 8
const FOCUS_MAX = 6
const IMG_MAX = 4_000_000

export const prereqSchema = z.object({
  id: z.string(),
  label: z.string(),
  reason: z.string(),
  known: z.boolean(),
})

export type PrereqItem = z.infer<typeof prereqSchema>

export const tutorChipSchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.string(),
})

export type TutorChip = z.infer<typeof tutorChipSchema>

export const stepFocusSchema = z.object({
  pid: z.string(),
  label: z.string(),
  tip: z.string(),
})

export type StepFocus = z.infer<typeof stepFocusSchema>

export const studyStepSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  articleId: z.string(),
  title: z.string(),
  feedTitle: z.string(),
  url: z.string(),
  order: z.number().int().nonnegative(),
  stage: z.nativeEnum(STEP_STAGE),
  source: z.nativeEnum(STEP_SRC),
  reason: z.string(),
  focus: z.array(stepFocusSchema),
  done: z.boolean(),
})

export type StudyStep = z.infer<typeof studyStepSchema>

export const topicMemSchema = z.object({
  boardId: z.string(),
  topic: z.string(),
  goal: z.string(),
  level: z.string(),
  phase: z.nativeEnum(TUTOR_PHASE),
  known: z.array(z.string()),
  gaps: z.array(z.string()),
  prefs: z.array(z.string()),
  prereqs: z.array(prereqSchema),
  summary: z.string(),
  compacted: z.number().int().nonnegative(),
  nextHint: z.string(),
  updatedAt: z.number().int(),
})

export type TopicMem = z.infer<typeof topicMemSchema>

export const tutorTurnSchema = z.object({
  id: z.string(),
  role: z.nativeEnum(TUTOR_ROLE),
  text: z.string(),
  chips: z.array(tutorChipSchema),
  branchId: z.string().nullable(),
  createdAt: z.number().int(),
})

export type TutorTurn = z.infer<typeof tutorTurnSchema>

export const branchSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  title: z.string(),
  why: z.string(),
  anchorId: z.string().nullable(),
  frameId: z.string().nullable(),
  targetId: z.string().nullable(),
  summary: z.string(),
  status: z.nativeEnum(BRANCH_STATE),
  updatedAt: z.number().int(),
})

export type TutorBranch = z.infer<typeof branchSchema>

export const tutorActSchema = z.object({
  kind: z.nativeEnum(TUTOR_ACT),
  label: z.string(),
  nodeIds: z.array(z.string()),
})

export type TutorAct = z.infer<typeof tutorActSchema>

export const tutorSigSchema = z.object({
  words: z.array(z.string()),
  nodes: z.number().int().nonnegative(),
  cards: z.number().int().nonnegative(),
  doneSteps: z.number().int().nonnegative(),
  totalSteps: z.number().int().nonnegative(),
})

export type TutorSig = z.infer<typeof tutorSigSchema>

export const tutorViewSchema = z.object({
  boardId: z.string(),
  memory: topicMemSchema,
  steps: z.array(studyStepSchema),
  turns: z.array(tutorTurnSchema),
  branches: z.array(branchSchema),
  activeBrId: z.string().nullable(),
  lastAct: tutorActSchema.nullable(),
  signals: tutorSigSchema,
  llmReady: z.boolean(),
})

export type TutorView = z.infer<typeof tutorViewSchema>

export const tutorInitSchema = z.strictObject({
  topic: z.string().trim().min(1).max(TOPIC_MAX),
  boardId: z.string().trim().min(1).max(ID_MAX).optional(),
})

export type TutorStartIn = z.infer<typeof tutorInitSchema>

export const tutorChatSchema = z.strictObject({
  text: z.string().trim().min(1).max(TEXT_MAX),
  articleId: z.string().trim().min(1).max(ID_MAX).optional(),
  branchId: z.string().trim().min(1).max(ID_MAX).optional(),
})

export type TutorChatIn = z.infer<typeof tutorChatSchema>

export const branchInSchema = z.strictObject({
  title: z.string().trim().min(1).max(TOPIC_MAX),
  why: z.string().trim().max(SHORT_MAX).optional(),
  anchorId: z.string().trim().min(1).max(ID_MAX).optional(),
})

export type BranchIn = z.infer<typeof branchInSchema>

export const foldInSchema = z.strictObject({
  summary: z.string().trim().max(TEXT_MAX).optional(),
})

export type FoldIn = z.infer<typeof foldInSchema>

export const checkInSchema = z.strictObject({
  imageData: z.string().min(1).max(IMG_MAX),
  note: z.string().trim().max(SHORT_MAX).optional(),
})

export type CanvasCheckIn = z.infer<typeof checkInSchema>

export const checkOutSchema = z.object({
  ok: z.boolean(),
  note: z.string(),
  fixed: z.number().int().nonnegative(),
})

export type CanvasCheckOut = z.infer<typeof checkOutSchema>

export const tutorPlanSchema = z.strictObject({
  knownIds: z.array(z.string().trim().min(1).max(SHORT_MAX)).max(TAGS_MAX).optional(),
  goal: z.string().trim().max(SHORT_MAX).optional(),
  level: z.string().trim().max(SHORT_MAX).optional(),
  fetchWeb: z.boolean().optional(),
})

export type TutorPlanIn = z.infer<typeof tutorPlanSchema>

export const memEditSchema = z.strictObject({
  topic: z.string().trim().min(1).max(TOPIC_MAX).optional(),
  goal: z.string().trim().max(SHORT_MAX).optional(),
  level: z.string().trim().max(SHORT_MAX).optional(),
  known: z.array(z.string().trim().min(1).max(TAG_MAX)).max(TAGS_MAX).optional(),
  gaps: z.array(z.string().trim().min(1).max(TAG_MAX)).max(TAGS_MAX).optional(),
  prefs: z.array(z.string().trim().min(1).max(TAG_MAX)).max(TAGS_MAX).optional(),
  prereqs: z.array(prereqSchema).max(CHIPS_MAX).optional(),
})

export type MemEditIn = z.infer<typeof memEditSchema>

export const stepEditSchema = z.strictObject({
  done: z.boolean().optional(),
  focus: z.array(stepFocusSchema).max(FOCUS_MAX).optional(),
})

export type StepEditIn = z.infer<typeof stepEditSchema>
