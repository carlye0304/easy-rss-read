import { tutorViewSchema } from '@easy-rss/shared'
import type {
  FoldIn,
  StepEditIn,
  TutorChatIn,
  TutorStartIn,
  TutorView,
} from '@easy-rss/shared'
import { HTTP, request, seg } from '@/api/client'

const BASE_URL = '/api/boards'
const START_URL = '/api/tutor/start'
const TUTOR_TIMEOUT = 60_000

export async function fetchTutor(boardId: string): Promise<TutorView> {
  return request(_tutorUrl(boardId), tutorViewSchema)
}

export async function startTutor(input: TutorStartIn): Promise<TutorView> {
  return request(START_URL, tutorViewSchema, {
    method: HTTP.POST,
    body: input,
    timeout: TUTOR_TIMEOUT,
  })
}

export async function postTutorChat(boardId: string, input: TutorChatIn): Promise<TutorView> {
  return request(`${_tutorUrl(boardId)}/chat`, tutorViewSchema, {
    method: HTTP.POST,
    body: input,
    timeout: TUTOR_TIMEOUT,
  })
}

export async function postTutorNext(boardId: string): Promise<TutorView> {
  return request(`${_tutorUrl(boardId)}/next`, tutorViewSchema, {
    method: HTTP.POST,
    timeout: TUTOR_TIMEOUT,
  })
}

export async function postNewChat(boardId: string): Promise<TutorView> {
  return request(`${_tutorUrl(boardId)}/new-chat`, tutorViewSchema, {
    method: HTTP.POST,
    timeout: TUTOR_TIMEOUT,
  })
}

export async function patchTutorStep(
  boardId: string,
  stepId: string,
  input: StepEditIn,
): Promise<TutorView> {
  return request(`${_tutorUrl(boardId)}/steps/${seg(stepId)}`, tutorViewSchema, {
    method: HTTP.PATCH,
    body: input,
  })
}

export async function postFoldBr(boardId: string, branchId: string, input: FoldIn = {}): Promise<TutorView> {
  return request(`${_tutorUrl(boardId)}/branches/${seg(branchId)}/fold`, tutorViewSchema, {
    method: HTTP.POST,
    body: input,
    timeout: TUTOR_TIMEOUT,
  })
}

export async function postPromBr(boardId: string, branchId: string): Promise<TutorView> {
  return request(`${_tutorUrl(boardId)}/branches/${seg(branchId)}/promote`, tutorViewSchema, {
    method: HTTP.POST,
    timeout: TUTOR_TIMEOUT,
  })
}

function _tutorUrl(boardId: string): string {
  return `${BASE_URL}/${seg(boardId)}/tutor`
}
