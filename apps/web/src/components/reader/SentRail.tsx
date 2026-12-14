import type { ReactElement } from 'react'
import { Languages } from 'lucide-react'
import { LayersPlus, NetworkPlus } from '@/components/chrome/Glyphs'
import { IconBtn } from '@/components/chrome/IconBtn'

export interface RailTarget {
  readonly pid: string
  readonly sid: string
  readonly text: string
  readonly top: number
  readonly left: number
}

export interface SentRailProps {
  readonly target: RailTarget
  readonly pinned: boolean
  readonly inCard: boolean
  readonly excerpted: boolean
  readonly onHold: (hold: boolean) => void
  readonly onPin: (target: RailTarget) => void
  readonly onCard: (sid: string) => void
  readonly onExcerpt: (pid: string, sid: string) => void
}

// Mac 悬停句子左侧浮现的 3 图标句侧栏
export function SentRail(props: SentRailProps): ReactElement {
  const { target } = props
  return (
    <div
      className="sent-rail"
      style={{ top: target.top, left: target.left }}
      onPointerEnter={() => {
        props.onHold(true)
      }}
      onPointerLeave={() => {
        props.onHold(false)
      }}
    >
      <IconBtn
        label="Translate sentence"
        keycap="⇧T"
        pressed={props.pinned}
        onPress={() => {
          props.onPin(target)
        }}
      >
        <Languages size={16} strokeWidth={1.75} />
      </IconBtn>
      <IconBtn
        label="Sentence card"
        keycap="S"
        pressed={props.inCard}
        onPress={() => {
          props.onCard(target.sid)
        }}
      >
        <LayersPlus done={props.inCard} size={16} />
      </IconBtn>
      <IconBtn
        label="Excerpt to board"
        keycap="M"
        pressed={props.excerpted}
        onPress={() => {
          props.onExcerpt(target.pid, target.sid)
        }}
      >
        <NetworkPlus done={props.excerpted} size={16} />
      </IconBtn>
    </div>
  )
}
