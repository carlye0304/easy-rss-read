import { NODE_KIND } from '@easy-rss/shared'
import type { Board, BoardIn, BoardList, NodeIn, NodeSaved } from '@easy-rss/shared'
import { rawParas, readClean } from '@/domains/ai/application/text'
import { createBoard, ensureBoard, listBoards } from '@/domains/boards/application/boards'
import { addNode } from '@/domains/boards/application/nodes'
import type { NodeDraft } from '@/domains/boards/application/nodes'
import { getArticle } from '@/domains/feeds/application/articles'
import { editPrefs, readPrefs } from '@/domains/feeds/application/prefs'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'
import { findPara, findSentence } from '@/flows/text'

export const CURRENT_BOARD = 'current'

export function boardsFor(now: number): BoardList {
  return listBoards(readPrefs(now).boardId, now)
}

export function boardIdOf(ref: string, now: number): string {
  if (ref !== CURRENT_BOARD) {
    return ref
  }
  const board = ensureBoard(readPrefs(now).boardId, now)
  return board.id
}

export function openBoard(input: BoardIn, now: number): Board {
  const board = createBoard(input, now)
  editPrefs({ boardId: board.id }, now)
  return board
}

export function addExcerpt(ref: string, input: NodeIn, now: number): NodeSaved {
  const boardId = boardIdOf(ref, now)
  const draft = input.anchor ? _excerptDraft(input) : _topicDraft(input)
  return addNode(boardId, draft, now)
}

function _excerptDraft(input: NodeIn): NodeDraft {
  const anchor = input.anchor ?? fail(ERR_CODE.BAD_INPUT, 'anchor is required', HTTP_STATUS.BAD_INPUT)
  const full = getArticle(anchor.articleId)
  const lists = [readClean(anchor.articleId, full.html).paras, rawParas(full.html)]
  const sentence = anchor.sid ? findSentence(lists, anchor.sid)?.sent.text : undefined
  const text = input.text || sentence || findPara(lists, anchor.pid)?.text || ''
  if (!text) {
    fail(ERR_CODE.NOT_FOUND, 'Anchor text not found', HTTP_STATUS.NOT_FOUND)
  }
  return {
    kind: NODE_KIND.EXCERPT,
    text,
    summary: input.summary ?? '',
    anchor,
    sourceId: full.article.feedId,
    title: full.article.title,
    color: full.article.color,
    parentId: input.parentId,
    x: input.x,
    y: input.y,
  }
}

function _topicDraft(input: NodeIn): NodeDraft {
  return {
    kind: input.kind ?? NODE_KIND.TOPIC,
    text: input.text ?? '',
    summary: input.summary ?? '',
    anchor: null,
    sourceId: null,
    title: '',
    color: '',
    parentId: input.parentId,
    x: input.x,
    y: input.y,
  }
}
