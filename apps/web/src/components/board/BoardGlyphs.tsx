import type { ReactElement } from 'react'

export interface GlyphProps {
  readonly size?: number
}

const DEFAULT_SIZE = 20

export function FrameBoxIcon({ size = DEFAULT_SIZE }: GlyphProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3H4q-2 0-2 2v3m20 0V5q0-2-2-2h-4M2 16v3q0 2 2 2h4m8 0h4q2 0 2-2v-3M6 7h12v10H6z" />
    </svg>
  )
}

export function LayersPlusIcon({ size = DEFAULT_SIZE }: GlyphProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform="translate(-1 -1) scale(.91)">
        <path d="m12 2 10 5-10 5L2 7Z" />
        <path d="m2 12 10 5 10-5M2 17l10 5 10-5" />
      </g>
      <circle cx="19" cy="19" r="6.2" fill="var(--surface)" stroke="none" />
      <path d="M19 15v8m-4-4h8" strokeWidth="2.1" />
    </svg>
  )
}

export function GripDotsIcon({ size = DEFAULT_SIZE }: GlyphProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
    >
      <circle cx="9" cy="5" r="1.65" />
      <circle cx="15" cy="5" r="1.65" />
      <circle cx="9" cy="12" r="1.65" />
      <circle cx="15" cy="12" r="1.65" />
      <circle cx="9" cy="19" r="1.65" />
      <circle cx="15" cy="19" r="1.65" />
    </svg>
  )
}
