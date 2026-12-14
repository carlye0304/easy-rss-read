import type { CSSProperties, ReactElement } from 'react'
import { ArrowUpRight, Trash2 } from 'lucide-react'
import type { MapNode } from '@easy-rss/shared'
import { LayersPlus } from '@/components/chrome/Glyphs'
import { IconBtn } from '@/components/chrome/IconBtn'
import type { Point } from '@/domain/board'

export interface NodeToolsProps {
  readonly node: MapNode
  readonly spot: Point
  readonly onToCard: () => void
  readonly onOpenSrc: () => void
  readonly onDelete: () => void
}

const PX = 'px'

export function NodeTools({
  node,
  spot,
  onToCard,
  onOpenSrc,
  onDelete,
}: NodeToolsProps): ReactElement {
  const carded = Boolean(node.cardId)
  return (
    <div
      className="pop map-tools"
      role="toolbar"
      aria-label="Node actions"
      style={_toolsStyle(spot)}
      onPointerDown={(ev) => ev.stopPropagation()}
    >
      <IconBtn label="Sentence card" keycap="S" pressed={carded} onPress={onToCard}>
        <LayersPlus done={carded} size={17} />
      </IconBtn>
      <IconBtn label="Open source" disabled={!node.anchor} onPress={onOpenSrc}>
        <ArrowUpRight size={17} strokeWidth={1.75} />
      </IconBtn>
      <IconBtn label="Delete node" keycap="⌫" onPress={onDelete}>
        <Trash2 size={17} strokeWidth={1.75} />
      </IconBtn>
    </div>
  )
}

function _toolsStyle(spot: Point): CSSProperties {
  return {
    left: `${String(spot.x)}${PX}`,
    top: `${String(spot.y)}${PX}`,
  }
}
