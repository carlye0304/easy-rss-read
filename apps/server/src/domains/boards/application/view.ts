import type { Board, BoardArt, BoardView, MapNode } from '@easy-rss/shared'
import { layoutTree } from '@/domains/boards/domain/layout'
import type { TreeItem } from '@/domains/boards/domain/layout'
import { readArts } from '@/domains/boards/infrastructure/art-rows'
import { readBoard, touchBoard } from '@/domains/boards/infrastructure/board-rows'
import { readEdges } from '@/domains/boards/infrastructure/edge-rows'
import { readNode, readNodes } from '@/domains/boards/infrastructure/node-rows'
import { setSpot } from '@/domains/boards/infrastructure/tree-rows'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

export function mustBoard(id: string): Board {
  return readBoard(id) ?? fail(ERR_CODE.NOT_FOUND, 'Board not found', HTTP_STATUS.NOT_FOUND)
}

export function mustNode(boardId: string, nodeId: string): MapNode {
  return readNode(boardId, nodeId) ?? fail(ERR_CODE.NOT_FOUND, 'Node not found', HTTP_STATUS.NOT_FOUND)
}

// 学习集文章的标题与来源色先取画板里该文摘录上记的值；flows 再用文章库里的最新信息覆盖
export function readView(boardId: string): BoardView {
  const nodes = readNodes(boardId)
  const articles = readArts(boardId).map((link): BoardArt => {
    const seen = nodes.find((node) => node.anchor?.articleId === link.articleId)
    return {
      id: link.articleId,
      title: seen?.title ?? '',
      feedTitle: '',
      color: seen?.color ?? '',
      count: link.count,
      addedAt: link.addedAt,
    }
  })
  return { board: mustBoard(boardId), nodes, edges: readEdges(boardId), articles }
}

// 收件区与自由定位节点以外的节点按 parentId + sortOrder 重排成左→右的树
export function relayout(boardId: string, now: number): void {
  const items = readNodes(boardId)
    .filter((node) => !node.inbox && !node.free)
    .map((node): TreeItem => ({
      id: node.id,
      parentId: node.parentId,
      order: node.sortOrder,
      collapsed: node.collapsed,
      frame: node.isFrame,
    }))
  for (const [id, spot] of layoutTree(items)) {
    setSpot(id, spot, now)
  }
  touchBoard(boardId, now)
}
