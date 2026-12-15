import type { CSSProperties, ReactElement } from 'react'
import { BookOpenText, Layers, LibraryBig } from 'lucide-react'
import { formatBadge } from '@/domain/nav'
import { ROOM } from '@/domain/route'
import type { Room } from '@/domain/route'

export interface RoomSwitcherProps {
  readonly room: Room
  readonly dueCount: number
  // 每次制卡 +1 递增，用作角标弹跳的 key
  readonly bump: number
  readonly hidden?: boolean
  readonly onRoom: (room: Room) => void
}

interface RoomSlot {
  readonly room: Room
  readonly label: string
  readonly Icon: typeof LibraryBig
}

const ICON_SIZE = 22
const STROKE = 1.7
const PROP_INDEX = '--index'

const SLOTS: readonly RoomSlot[] = Object.freeze([
  { room: ROOM.SHELF, label: 'Library', Icon: LibraryBig },
  { room: ROOM.STUDIO, label: 'Studio', Icon: BookOpenText },
  { room: ROOM.REVIEW, label: 'Review', Icon: Layers },
])

// 房间胶囊：唯一的黑墨滑块按槽位滑动，复习槽带到期角标；进入复习后整体收起
export function RoomSwitcher({ room, dueCount, bump, hidden, onRoom }: RoomSwitcherProps): ReactElement {
  const index = Math.max(0, SLOTS.findIndex((slot) => slot.room === room))
  const away = room === ROOM.REVIEW || room === ROOM.SETTINGS || Boolean(hidden)
  const badge = formatBadge(dueCount)
  return (
    <nav
      className="rooms segment"
      aria-label="Rooms"
      data-away={away || undefined}
      inert={away}
      style={_indexStyle(index)}
    >
      <i className="slider" aria-hidden="true" />
      {SLOTS.map(({ room: slot, label, Icon }) => (
        <button
          key={slot}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={slot === room}
          onClick={() => {
            onRoom(slot)
          }}
        >
          <Icon size={ICON_SIZE} strokeWidth={STROKE} aria-hidden="true" />
          {slot === ROOM.REVIEW ? (
            <b className="room-badge pop-in" key={bump} data-fly="review" hidden={!badge}>
              {badge}
            </b>
          ) : null}
        </button>
      ))}
    </nav>
  )
}

function _indexStyle(index: number): CSSProperties {
  const style: CSSProperties & Record<string, string> = {
    [PROP_INDEX]: String(index),
  }
  return style
}
