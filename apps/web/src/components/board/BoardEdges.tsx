import type { ReactElement } from 'react'
import type { EdgeLine, WireLine } from '@/domain/board'

export interface BoardEdgesProps {
  readonly edges: readonly EdgeLine[]
  readonly wire: WireLine | null
  readonly onDropEdge: (edgeId: string) => void
}

export function BoardEdges({ edges, wire, onDropEdge }: BoardEdgesProps): ReactElement {
  const grads = edges.filter((edge) => edge.gradId !== null)
  return (
    <svg className="map-edges" aria-hidden="true">
      {grads.length > 0 ? (
        <defs>
          {grads.map((edge) => (
            <linearGradient
              key={edge.gradId}
              id={edge.gradId ?? undefined}
              gradientUnits="userSpaceOnUse"
              x1={edge.start.x}
              y1={edge.start.y}
              x2={edge.end.x}
              y2={edge.end.y}
            >
              <stop offset="0%" stopColor={edge.fromInk} />
              <stop offset="100%" stopColor={edge.toInk} />
            </linearGradient>
          ))}
        </defs>
      ) : null}
      {edges.map((edge) => (
        <g key={edge.id}>
          <path className="map-edge" d={edge.d} stroke={edge.stroke} />
          <path
            className="map-edge-hit"
            d={edge.d}
            onDoubleClick={(ev) => {
              ev.stopPropagation()
              onDropEdge(edge.id)
            }}
          />
        </g>
      ))}
      {wire ? (
        <g className="map-wire-group">
          <path className="map-wire" d={wire.d} />
          <circle className="map-wire-tip" cx={wire.end.x} cy={wire.end.y} r={4} />
        </g>
      ) : null}
    </svg>
  )
}
