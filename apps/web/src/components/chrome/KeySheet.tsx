import type { ReactElement } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Languages,
  ListTree,
  Orbit,
  PanelRight,
  RefreshCw,
  Sparkles,
  Volume2,
} from 'lucide-react'
import { LayersPlus, NetworkPlus } from '@/components/chrome/Glyphs'

export interface KeySheetProps {
  readonly onClose: () => void
}

const STROKE = 1.75

// 键位速查浮层：只显示键帽与对应图标，无说明句
export function KeySheet({ onClose }: KeySheetProps): ReactElement {
  return (
    <div className="key-backdrop" onClick={onClose}>
      <div
        className="key-sheet pop"
        role="dialog"
        aria-label="Shortcuts"
        onClick={(ev) => {
          ev.stopPropagation()
        }}
      >
        <KeyPair cap="J"><ArrowDown size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="K"><ArrowUp size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="C"><Sparkles size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="T"><Languages size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="S"><LayersPlus done={false} size={16} /></KeyPair>
        <KeyPair cap="M"><NetworkPlus done={false} size={16} /></KeyPair>
        <KeyPair cap="\"><PanelRight size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="R"><RefreshCw size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="P"><Volume2 size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="⌘L"><ListTree size={16} strokeWidth={STROKE} /></KeyPair>
        <KeyPair cap="⌘K"><Orbit size={16} strokeWidth={STROKE} /></KeyPair>
      </div>
    </div>
  )
}

function KeyPair({
  cap,
  children,
}: {
  readonly cap: string
  readonly children: ReactElement
}): ReactElement {
  return (
    <div className="key-pair">
      <span className="key-icon">{children}</span>
      <kbd>{cap}</kbd>
    </div>
  )
}
