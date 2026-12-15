import { memo } from 'react'
import type { ReactElement } from 'react'
import { INK_TOOL } from '@easy-rss/shared'
import type { InkStroke } from '@easy-rss/shared'
import { cachedMarker, cachedOutline } from '@/components/board/live/paintInk'

const MARKER_OPACITY = 0.34

export const StrokeList = memo(function StrokeListInner({
  strokes,
}: {
  readonly strokes: readonly InkStroke[]
}): ReactElement {
  return (
    <>
      {strokes.map((item) => (
        <StrokeItem key={item.id} stroke={item} />
      ))}
    </>
  )
})

const StrokeItem = memo(function StrokePath({ stroke }: { readonly stroke: InkStroke }): ReactElement {
  if (stroke.tool === INK_TOOL.MARKER) {
    return (
      <path
        data-stroke-id={stroke.id}
        className="ink-marker"
        d={cachedMarker(stroke.points)}
        stroke={stroke.color}
        strokeWidth={stroke.width}
        opacity={MARKER_OPACITY}
      />
    )
  }
  return (
    <path
      data-stroke-id={stroke.id}
      className="ink-pen"
      d={cachedOutline(stroke.points, stroke.width)}
      fill={stroke.color}
    />
  )
})
