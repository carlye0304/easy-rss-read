import type { CSSProperties, ReactElement } from 'react'
import type { MapNode } from '@easy-rss/shared'
import { BoardBar } from '@/components/board/BoardBar'
import { BoardCanvas } from '@/components/board/BoardCanvas'
import { topicCenter } from '@/domain/board'
import { boardInk, boardWash } from '@/domain/theme'
import { openSource } from '@/store/app-store'
import {
  cardFromNode,
  deleteBoardNode,
  linkBoardNodes,
  moveBoardNode,
  pickNode,
  renameBoard,
  unlinkBoardEdge,
  useBoard,
} from '@/store/board-store'
import { useBoardStage } from '@/views/board/useBoardStage'

export interface BoardViewProps {
  readonly docked: boolean
}

interface MapStyle extends CSSProperties {
  readonly '--board-ink'?: string
  readonly '--board-wash'?: string
}

const FALLBACK_HUE = 'yellow'

export function BoardView({ docked }: BoardViewProps): ReactElement {
  const snap = useBoard()
  const stage = useBoardStage(docked, snap.selectedId)
  const color = snap.board?.color ?? FALLBACK_HUE

  return (
    <section className="map" data-docked={docked || undefined} style={_mapStyle(color)}>
      <BoardBar
        board={snap.board}
        boards={snap.boards}
        onSwitch={stage.chooseBoard}
        onCreate={stage.createBoard}
        onRename={(name) => void renameBoard(name)}
        onLayout={stage.runLayout}
        onAddTopic={() => stage.createAt(topicCenter(stage.pan, stage.viewSize, docked))}
      />
      <BoardCanvas
        nodes={snap.view?.nodes ?? []}
        edges={snap.view?.edges ?? []}
        selectedId={snap.selectedId}
        editingId={stage.editingId}
        docked={docked}
        pan={stage.pan}
        onPan={stage.setPan}
        onViewResize={stage.setViewSize}
        onPick={pickNode}
        onMoveNode={(id, spot) => void moveBoardNode(id, spot)}
        onConnect={(from, to) => void linkBoardNodes(from, to)}
        onDropEdge={(edgeId) => void unlinkBoardEdge(edgeId)}
        onAddAt={stage.createAt}
        onStartEdit={stage.setEditingId}
        onSaveEdit={stage.saveNode}
        onStopEdit={() => stage.setEditingId(null)}
        onToCard={(id) => void cardFromNode(id)}
        onOpenSrc={_jumpSource}
        onDelete={(id) => void deleteBoardNode(id)}
      />
    </section>
  )
}

function _jumpSource(node: MapNode): void {
  if (!node.anchor) {
    return
  }
  openSource({
    articleId: node.anchor.articleId,
    pid: node.anchor.pid,
    sid: node.anchor.sid ?? null,
  })
}

function _mapStyle(color: string): MapStyle {
  return {
    '--board-ink': boardInk(color),
    '--board-wash': boardWash(color),
  }
}
