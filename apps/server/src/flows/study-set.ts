import type { Article, BoardArt, BoardList, BoardPeek, BoardView } from '@easy-rss/shared'
import { addArticle, boardArtIds, dropArticle } from '@/domains/boards/application/arts'
import { articleCards } from '@/domains/feeds/application/articles'
import { dropArtStep } from '@/domains/tutor/application/state'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

// 书架封面卡最多叠放 3 篇文章
const PEEK_COUNT = 3

// 学习集文章换成文章库里的最新标题 / 来源 / 来源色；已不在库里的文章保留画板摘录上记的信息
export function studyView(view: BoardView): BoardView {
  const found = _byId(view.articles.map((art) => art.id))
  const articles = view.articles.map((art): BoardArt => {
    const meta = found.get(art.id)
    return meta ? { ...art, title: meta.title, feedTitle: meta.feedTitle, color: meta.color } : art
  })
  return { ...view, articles }
}

// 1-Tap 收入学习集：文章必须在库里
export function addStudyArt(boardId: string, articleId: string, now: number): BoardView {
  if (articleCards([articleId]).length === 0) {
    fail(ERR_CODE.NOT_FOUND, 'Article not found', HTTP_STATUS.NOT_FOUND)
  }
  return studyView(addArticle(boardId, articleId, now))
}

export function dropStudyArt(boardId: string, articleId: string, now: number): BoardView {
  dropArtStep(boardId, articleId)
  return studyView(dropArticle(boardId, articleId, now))
}

// 书架：每个学习集带上前 3 篇文章的标题与来源色
export function withPeeks(list: BoardList): BoardList {
  const boards = list.boards.map((board) => {
    const ids = boardArtIds(board.id).slice(0, PEEK_COUNT)
    const found = _byId(ids)
    const previewArts = ids.map((id): BoardPeek => {
      const meta = found.get(id)
      return { id, title: meta?.title ?? '', color: meta?.color ?? '' }
    })
    return { ...board, previewArts }
  })
  return { ...list, boards }
}

function _byId(ids: string[]): Map<string, Article> {
  return new Map(articleCards(ids).map((art) => [art.id, art]))
}
