import { useEffect, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { Check, ChevronDown, Files, Languages, Maximize2, Orbit, PanelLeft, PanelRight, Plus, Settings, Sparkles, Star } from 'lucide-react'
import type { Board, BoardArt } from '@easy-rss/shared'
import { TypeGlyph } from '@/components/chrome/Glyphs'
import { IconBtn } from '@/components/chrome/IconBtn'
import { DocDrawer } from '@/components/studio/DocDrawer'
import { boardCloth } from '@/domain/theme'
import { MAP_SIDE } from '@/util/split-pref'
import type { MapSide } from '@/util/split-pref'

export interface StudioHeaderProps {
  readonly board: Board | null
  readonly boards: readonly Board[]
  readonly articles: readonly BoardArt[]
  readonly activeArtId: string | null
  readonly mapOpen: boolean
  readonly mapSide: MapSide
  readonly tutorOpen: boolean
  readonly cleanOn: boolean
  readonly cleanReady: boolean
  readonly bilingual: boolean
  readonly transErr: boolean
  readonly starred: boolean
  readonly typeOpen: boolean
  readonly focusMode: boolean
  readonly onShelf: () => void
  readonly onSwitchBoard: (boardId: string) => void
  readonly onNewBoard: () => void
  readonly onSelectArt: (articleId: string) => void
  readonly onDropArt: (articleId: string) => void
  readonly onAddArt: () => void
  readonly onToggleMap: () => void
  readonly onToggleTutor: () => void
  readonly onClean: () => void
  readonly onTrans: () => void
  readonly onStar: () => void
  readonly onType: () => void
  readonly onSettings: () => void
  readonly onToggleFocus: () => void
}

const STROKE = 1.75
const PROP_CLOTH = '--cloth'
const PROP_SILK = '--silk'
const PROP_C = '--c'
const FILL_CUR = 'currentColor'
const FILL_NONE = 'none'
const GLEAM_CLS = 'gleam'
const KEY_ESC = 'Escape'
const EVT_KEYDOWN = 'keydown'

export function StudioHeader(props: StudioHeaderProps): ReactElement {
  const [setsOpen, setSetsOpen] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)
  useEffect(() => {
    if (!setsOpen && !docsOpen) {
      return undefined
    }
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === KEY_ESC) {
        setSetsOpen(false)
        setDocsOpen(false)
      }
    }
    window.addEventListener(EVT_KEYDOWN, onKey)
    return () => { window.removeEventListener(EVT_KEYDOWN, onKey) }
  }, [setsOpen, docsOpen])
  return (
    <header className="topline studio-top">
      <div className="studio-brand">
        <BrandBar
          props={props}
          setsOpen={setsOpen}
          docsOpen={docsOpen}
          onToggleSets={() => {
            setDocsOpen(false)
            setSetsOpen((v) => !v)
          }}
          onToggleDocs={() => {
            setSetsOpen(false)
            setDocsOpen((v) => !v)
          }}
        />
        <BrandMenus
          props={props}
          setsOpen={setsOpen}
          docsOpen={docsOpen}
          onCloseSets={() => { setSetsOpen(false) }}
          onCloseDocs={() => { setDocsOpen(false) }}
        />
      </div>
      <StudioTools {...props} />
    </header>
  )
}

function BrandBar({
  props,
  setsOpen,
  docsOpen,
  onToggleSets,
  onToggleDocs,
}: {
  readonly props: StudioHeaderProps
  readonly setsOpen: boolean
  readonly docsOpen: boolean
  readonly onToggleSets: () => void
  readonly onToggleDocs: () => void
}): ReactElement {
  const color = props.board?.color ?? ''
  return (
    <>
      <button
        type="button"
        className="set-name"
        aria-label="Switch study set"
        aria-pressed={setsOpen}
        onClick={onToggleSets}
      >
        <i className="mini-book" style={_bookStyle(color)} aria-hidden="true">
          <i className="mini-ribbon" />
        </i>
        <span data-content="board">{props.board?.name ?? ''}</span>
        <ChevronDown size={14} strokeWidth={STROKE} className="set-chev" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="doc-pill"
        aria-label="Study set articles"
        aria-pressed={docsOpen}
        onClick={onToggleDocs}
      >
        <Files size={14} strokeWidth={STROKE} aria-hidden="true" />
        <span>{props.articles.length}</span>
      </button>
    </>
  )
}

function BrandMenus({
  props,
  setsOpen,
  docsOpen,
  onCloseSets,
  onCloseDocs,
}: {
  readonly props: StudioHeaderProps
  readonly setsOpen: boolean
  readonly docsOpen: boolean
  readonly onCloseSets: () => void
  readonly onCloseDocs: () => void
}): ReactElement {
  return (
    <>
      {setsOpen ? (
        <SetDrawer
          boards={props.boards}
          activeId={props.board?.id ?? null}
          onClose={onCloseSets}
          onPick={(id) => {
            onCloseSets()
            props.onSwitchBoard(id)
          }}
          onCreate={() => {
            onCloseSets()
            props.onNewBoard()
          }}
        />
      ) : null}
      {docsOpen ? (
        <DocDrawer
          articles={props.articles}
          activeId={props.activeArtId}
          onSelect={props.onSelectArt}
          onDrop={props.onDropArt}
          onAdd={props.onAddArt}
          onClose={onCloseDocs}
        />
      ) : null}
    </>
  )
}

function StudioTools(props: StudioHeaderProps): ReactElement {
  return (
    <div className="studio-actions">
      {props.activeArtId ? <ArtTools {...props} /> : null}
      <IconBtn label="Appearance" pressed={props.typeOpen} onPress={props.onType}>
        <TypeGlyph />
      </IconBtn>
      <IconBtn label="Settings" onPress={props.onSettings}>
        <Settings size={17} strokeWidth={STROKE} />
      </IconBtn>
      <IconBtn label="Immersive focus" keycap="F" pressed={props.focusMode} onPress={props.onToggleFocus}>
        <Maximize2 size={16} strokeWidth={STROKE} />
      </IconBtn>
      <IconBtn label="Mind map" keycap="\" pressed={props.mapOpen} onPress={props.onToggleMap}>
        {props.mapSide === MAP_SIDE.LEFT ? (
          <PanelLeft size={18} strokeWidth={STROKE} />
        ) : (
          <PanelRight size={18} strokeWidth={STROKE} />
        )}
      </IconBtn>
      <IconBtn label="Study companion" keycap="⌘K" pressed={props.tutorOpen} onPress={props.onToggleTutor}>
        <Orbit size={18} strokeWidth={STROKE} />
      </IconBtn>
    </div>
  )
}

function ArtTools(props: StudioHeaderProps): ReactElement {
  return (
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
      <IconBtn label="Bilingual" keycap="T" pressed={props.bilingual} onPress={props.onTrans}>
        <Languages size={18} strokeWidth={STROKE} />
        {props.transErr ? <span className="danger-dot" aria-hidden="true" /> : null}
      </IconBtn>
      <IconBtn label="Star article" keycap="⇧*" pressed={props.starred} onPress={props.onStar}>
        <Star size={18} strokeWidth={STROKE} fill={props.starred ? FILL_CUR : FILL_NONE} />
      </IconBtn>
    </>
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
