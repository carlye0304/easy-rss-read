import { useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { Check, ChevronDown, Languages, Plus, Sparkles, Star } from 'lucide-react'
import type { Board } from '@easy-rss/shared'
import { TypeGlyph } from '@/components/chrome/Glyphs'
import { IconBtn } from '@/components/chrome/IconBtn'
import { boardCloth } from '@/domain/theme'

export interface StudioHeaderProps {
  readonly board: Board | null
  readonly boards: readonly Board[]
  readonly hasArticle: boolean
  readonly cleanOn: boolean
  readonly cleanReady: boolean
  readonly bilingual: boolean
  readonly transErr: boolean
  readonly starred: boolean
  readonly typeOpen: boolean
  readonly onShelf: () => void
  readonly onSwitchBoard: (boardId: string) => void
  readonly onNewBoard: () => void
  readonly onClean: () => void
  readonly onTrans: () => void
  readonly onStar: () => void
  readonly onType: () => void
}

const STROKE = 1.75
const PROP_CLOTH = '--cloth'
const PROP_SILK = '--silk'
const PROP_C = '--c'
const FILL_CUR = 'currentColor'
const FILL_NONE = 'none'
const GLEAM_CLS = 'gleam'

export function StudioHeader(props: StudioHeaderProps): ReactElement {
  const [setsOpen, setSetsOpen] = useState(false)
  const color = props.board?.color ?? ''
  return (
    <header className="topline studio-top">
      <div className="studio-brand">
        <button
          type="button"
          className="set-name"
          aria-label="Back to library"
          title="Back to library"
          onClick={props.onShelf}
        >
          <i className="mini-book" style={_bookStyle(color)} aria-hidden="true">
            <i className="mini-ribbon" />
          </i>
          <span data-content="board">{props.board?.name ?? ''}</span>
        </button>
        <IconBtn
          label="Switch study set"
          pressed={setsOpen}
          className="set-pick-btn"
          onPress={() => { setSetsOpen((v) => !v) }}
        >
          <ChevronDown size={15} strokeWidth={STROKE} />
        </IconBtn>
        {setsOpen ? (
          <SetDrawer
            boards={props.boards}
            activeId={props.board?.id ?? null}
            onClose={() => { setSetsOpen(false) }}
            onPick={(id) => {
              setSetsOpen(false)
              props.onSwitchBoard(id)
            }}
            onCreate={() => {
              setSetsOpen(false)
              props.onNewBoard()
            }}
          />
        ) : null}
      </div>
      <StudioTools {...props} />
    </header>
  )
}

function StudioTools(props: StudioHeaderProps): ReactElement {
  return (
    <div className="studio-actions">
      {props.hasArticle ? (
        <>
          <IconBtn
            label="Clean article"
            keycap="C"
            pressed={props.cleanOn}
            className={props.cleanReady ? GLEAM_CLS : undefined}
            onPress={props.onClean}
          >
            <Sparkles size={18} strokeWidth={STROKE} />
          </IconBtn>
          <IconBtn
            label="Bilingual"
            keycap="T"
            pressed={props.bilingual}
            onPress={props.onTrans}
          >
            <Languages size={18} strokeWidth={STROKE} />
            {props.transErr ? <span className="danger-dot" aria-hidden="true" /> : null}
          </IconBtn>
          <IconBtn
            label="Star article"
            keycap="⇧*"
            pressed={props.starred}
            onPress={props.onStar}
          >
            <Star
              size={18}
              strokeWidth={STROKE}
              fill={props.starred ? FILL_CUR : FILL_NONE}
            />
          </IconBtn>
        </>
      ) : null}
      <IconBtn label="Appearance" pressed={props.typeOpen} onPress={props.onType}>
        <TypeGlyph />
      </IconBtn>
    </div>
  )
}

function SetDrawer({
  boards,
  activeId,
  onClose,
  onPick,
  onCreate,
}: {
  readonly boards: readonly Board[]
  readonly activeId: string | null
  readonly onClose: () => void
  readonly onPick: (id: string) => void
  readonly onCreate: () => void
}): ReactElement {
  return (
    <>
      <div className="pop-backdrop" onClick={onClose} />
      <div className="pop picker set-pop" role="menu" aria-label="Study sets">
        {boards.map((item) => {
          const active = item.id === activeId
          return (
            <button
              key={item.id}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              aria-pressed={active}
              onClick={() => { onPick(item.id) }}
            >
              <i className="dot" style={_dotStyle(boardCloth(item.color).cloth)} aria-hidden="true" />
              <span data-content="board">{item.name}</span>
              <b className="tab-count">{item.artCount}</b>
              {active ? <Check size={15} strokeWidth={2} aria-hidden="true" /> : null}
            </button>
          )
        })}
        <button
          type="button"
          role="menuitem"
          aria-label="New study set"
          className="picker-new"
          onClick={onCreate}
        >
          <Plus size={16} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}

function _bookStyle(color: string): CSSProperties {
  const tone = boardCloth(color)
  const style: CSSProperties & Record<string, string> = {
    [PROP_CLOTH]: tone.cloth,
    [PROP_SILK]: tone.silk,
  }
  return style
}

function _dotStyle(clothVar: string): CSSProperties {
  const style: CSSProperties & Record<string, string> = {
    [PROP_C]: clothVar,
  }
  return style
}
