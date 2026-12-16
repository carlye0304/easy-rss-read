import type { ReactElement } from 'react'
import {
  BringToFront,
  Combine,
  Focus,
  Group,
  IndentDecrease,
  IndentIncrease,
  Pencil,
  Plus,
  SendToBack,
  Shapes,
  Square,
  Squircle,
  Trash2,
} from 'lucide-react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { MapNode, NodeShape } from '@easy-rss/shared'
import { FrameBoxIcon, LayersPlusIcon } from '@/components/board/BoardGlyphs'
import type { DotStyle } from '@/components/board/NodeParts'
import { BATCH_TAGS, LAYER_DIR, TAG_NAME, tagVar } from '@/domain/board'
import type { LayerDir, TagTone } from '@/domain/board'
import { TREE_ACT } from '@/domain/tree/moves'
import type { TreeAct } from '@/domain/tree/moves'

export interface BatchBarProps {
  readonly count: number
  readonly multi: boolean
  readonly singleNode: MapNode | null
  readonly onGroup: () => void
  readonly onMerge: () => void
  readonly onTag: (tone: TagTone) => void
  readonly onCards: () => void
  readonly onRemove: () => void
  readonly onStep: (nodeId: string, act: TreeAct) => void
  readonly onAddChild: (nodeId: string) => void
  readonly onFrame: (nodeId: string) => void
  readonly onFocus: (nodeId: string) => void
  readonly onShape: (nodeId: string, shape: NodeShape) => void
  readonly onBatchCorner: () => void
  readonly onLayer: (nodeId: string, dir: LayerDir) => void
  readonly onEdit: (nodeId: string) => void
}

const MIN_PAIR = 2
const ICON_SIZE = 19
const TIP_ROUND = '切换圆角'
const TIP_SHARP = '切换方角'
const SHAPE_ORDER: readonly NodeShape[] = [
  NODE_SHAPE.CARD,
  NODE_SHAPE.RECT,
  NODE_SHAPE.PILL,
  NODE_SHAPE.DIAMOND,
  NODE_SHAPE.TEXT,
]

export function BatchBar(props: BatchBarProps): ReactElement | null {
  if (props.count <= 0) {
    return null
  }
  const single = props.count === 1 && !props.multi && props.singleNode
  if (single) {
    return <SingleTools node={single} {...props} />
  }
  const pairDisabled = props.count < MIN_PAIR
  return (
    <div className="board-batch" role="toolbar" aria-label="Selection actions">
      <strong>{props.count}</strong>
      <button type="button" aria-label="Group" disabled={pairDisabled} onClick={props.onGroup}>
        <Group size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Merge" disabled={pairDisabled} onClick={props.onMerge}>
        <Combine size={ICON_SIZE} />
      </button>
      {BATCH_TAGS.map((tone) => {
        const dotStyle: DotStyle = { '--c': tagVar(tone) }
        return (
          <button
            key={tone}
            type="button"
            aria-label={TAG_NAME[tone]}
            onClick={() => props.onTag(tone)}
          >
            <i className="board-dot" style={dotStyle} aria-hidden="true" />
          </button>
        )
      })}
      <button type="button" aria-label="Toggle corner style" title="批量切换圆角/方角" onClick={props.onBatchCorner}>
        <Square size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Review cards" onClick={props.onCards}>
        <LayersPlusIcon size={ICON_SIZE} />
      </button>
      <button type="button" className="is-danger" aria-label="Delete" onClick={props.onRemove}>
        <Trash2 size={ICON_SIZE} />
      </button>
    </div>
  )
}

interface SingleToolsProps extends BatchBarProps {
  readonly node: MapNode
}

function SingleTools(props: SingleToolsProps): ReactElement {
  const { node } = props
  return (
    <div className="board-batch" role="toolbar" aria-label="Node actions">
      <button
        type="button"
        aria-label="Outdent"
        disabled={node.parentId === null}
        onClick={() => props.onStep(node.id, TREE_ACT.OUTDENT)}
      >
        <IndentDecrease size={ICON_SIZE} />
      </button>
      <button
        type="button"
        aria-label="Indent"
        onClick={() => props.onStep(node.id, TREE_ACT.INDENT)}
      >
        <IndentIncrease size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Add child" onClick={() => props.onAddChild(node.id)}>
        <Plus size={ICON_SIZE} />
      </button>
      <button
        type="button"
        aria-label="Framework"
        aria-pressed={node.isFrame}
        onClick={() => props.onFrame(node.id)}
      >
        <FrameBoxIcon size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Focus" onClick={() => props.onFocus(node.id)}>
        <Focus size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Shape" onClick={() => props.onShape(node.id, _nextShape(node.shape))}>
        <Shapes size={ICON_SIZE} />
      </button>
      <CornerBtn node={node} onShape={props.onShape} />
      <LayerBtns nodeId={node.id} onLayer={props.onLayer} />
      <button type="button" aria-label="Edit" onClick={() => props.onEdit(node.id)}>
        <Pencil size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Review card" onClick={props.onCards}>
        <LayersPlusIcon size={ICON_SIZE} />
      </button>
      <button type="button" className="is-danger" aria-label="Delete" onClick={props.onRemove}>
        <Trash2 size={ICON_SIZE} />
      </button>
    </div>
  )
}

function CornerBtn({ node, onShape }: { readonly node: MapNode; readonly onShape: (id: string, shape: NodeShape) => void }): ReactElement | null {
  if (node.shape !== NODE_SHAPE.CARD && node.shape !== NODE_SHAPE.RECT) {
    return null
  }
  const sharp = node.shape === NODE_SHAPE.RECT
  return (
    <button
      type="button"
      aria-label="Toggle corner style"
      title={sharp ? TIP_ROUND : TIP_SHARP}
      onClick={() => onShape(node.id, sharp ? NODE_SHAPE.CARD : NODE_SHAPE.RECT)}
    >
      {sharp ? <Squircle size={ICON_SIZE} /> : <Square size={ICON_SIZE} />}
    </button>
  )
}

function LayerBtns({ nodeId, onLayer }: { readonly nodeId: string; readonly onLayer: (id: string, dir: LayerDir) => void }): ReactElement {
  return (
    <>
      <button type="button" aria-label="Bring to front" title="置于顶层 (])" onClick={() => onLayer(nodeId, LAYER_DIR.FRONT)}>
        <BringToFront size={ICON_SIZE} />
      </button>
      <button type="button" aria-label="Send to back" title="置于底层 ([)" onClick={() => onLayer(nodeId, LAYER_DIR.BACK)}>
        <SendToBack size={ICON_SIZE} />
      </button>
    </>
  )
}

function _nextShape(cur: NodeShape): NodeShape {
  const idx = SHAPE_ORDER.indexOf(cur)
  return SHAPE_ORDER[(idx + 1) % SHAPE_ORDER.length] ?? NODE_SHAPE.CARD
}
