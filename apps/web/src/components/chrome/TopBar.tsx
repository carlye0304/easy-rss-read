import type { ReactElement } from 'react'
import {
  ChevronLeft,
  Circle,
  CircleDot,
  Languages,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Sparkles,
  Star,
} from 'lucide-react'
import { READ_SCOPE, VIEW_MODE } from '@easy-rss/shared'
import type { ReadScope, ViewMode } from '@easy-rss/shared'
import { IconBtn } from '@/components/chrome/IconBtn'

export interface TopBarProps {
  readonly mode: ViewMode
  readonly hasArticle: boolean
  readonly sideOpen: boolean
  readonly dockOpen: boolean
  readonly scope: ReadScope
  readonly syncing: boolean
  readonly syncErr: boolean
  readonly cleanOn: boolean
  readonly cleanReady: boolean
  readonly bilingual: boolean
  readonly transErr: boolean
  readonly starred: boolean
  readonly typeOpen: boolean
  readonly hideMobile?: boolean
  readonly tabs: ReactElement
  readonly onBack: () => void
  readonly onSide: () => void
  readonly onScope: (scope: ReadScope) => void
  readonly onSync: () => void
  readonly onClean: () => void
  readonly onTrans: () => void
  readonly onType: () => void
  readonly onStar: () => void
  readonly onDock: () => void
}

const STROKE = 1.75
const SPIN_CLS = 'spin'
const GLEAM_CLS = 'gleam'
const FILL_CUR = 'currentColor'
const FILL_NONE = 'none'

export function TopBar(props: TopBarProps): ReactElement {
  return (
    <header
      className="topbar"
      data-mode={props.mode}
      data-article={props.hasArticle || undefined}
      data-hide={props.hideMobile || undefined}
      onDoubleClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          props.onSide()
        }
      }}
    >
      <LeftCluster
        mode={props.mode}
        hasArticle={props.hasArticle}
        sideOpen={props.sideOpen}
        scope={props.scope}
        syncing={props.syncing}
        syncErr={props.syncErr}
        onBack={props.onBack}
        onSide={props.onSide}
        onScope={props.onScope}
        onSync={props.onSync}
      />
      <div className="topbar-mid">{props.tabs}</div>
      <RightCluster
        showReader={props.mode === VIEW_MODE.READ && props.hasArticle}
        dockOpen={props.dockOpen}
        cleanOn={props.cleanOn}
        cleanReady={props.cleanReady}
        bilingual={props.bilingual}
        transErr={props.transErr}
        starred={props.starred}
        typeOpen={props.typeOpen}
        onClean={props.onClean}
        onTrans={props.onTrans}
        onType={props.onType}
        onStar={props.onStar}
        onDock={props.onDock}
      />
    </header>
  )
}

interface LeftProps {
  readonly mode: ViewMode
  readonly hasArticle: boolean
  readonly sideOpen: boolean
  readonly scope: ReadScope
  readonly syncing: boolean
  readonly syncErr: boolean
  readonly onBack: () => void
  readonly onSide: () => void
  readonly onScope: (scope: ReadScope) => void
  readonly onSync: () => void
}

function LeftCluster(props: LeftProps): ReactElement {
  return (
    <div className="topbar-left">
      {props.mode === VIEW_MODE.READ && props.hasArticle ? (
        <IconBtn label="Library" className="only-mobile" onPress={props.onBack}>
          <ChevronLeft size={21} strokeWidth={STROKE} />
        </IconBtn>
      ) : null}
      <IconBtn
        label="Sidebar"
        className="hide-mobile"
        pressed={props.sideOpen}
        keycap="⌘⇧F"
        onPress={props.onSide}
      >
        <PanelLeft size={19} strokeWidth={STROKE} />
      </IconBtn>
      <ScopeGroup scope={props.scope} onScope={props.onScope} />
      <IconBtn
        label="Sync"
        keycap="R"
        className="sync-btn"
        onPress={props.onSync}
      >
        <RefreshCw
          size={18}
          strokeWidth={STROKE}
          className={props.syncing ? SPIN_CLS : undefined}
        />
        {props.syncErr ? <span className="danger-dot" /> : null}
      </IconBtn>
    </div>
  )
}

function ScopeGroup({
  scope,
  onScope,
}: {
  readonly scope: ReadScope
  readonly onScope: (scope: ReadScope) => void
}): ReactElement {
  return (
    <div className="scope-bar" role="group" aria-label="Filter">
      <IconBtn
        label="Unread"
        keycap="⌥1"
        pressed={scope === READ_SCOPE.UNREAD}
        onPress={() => {
          onScope(READ_SCOPE.UNREAD)
        }}
      >
        <CircleDot size={16} strokeWidth={STROKE} />
      </IconBtn>
      <IconBtn
        label="All"
        keycap="⌥2"
        pressed={scope === READ_SCOPE.ALL}
        onPress={() => {
          onScope(READ_SCOPE.ALL)
        }}
      >
        <Circle size={16} strokeWidth={STROKE} />
      </IconBtn>
      <IconBtn
        label="Starred"
        keycap="⌥3"
        pressed={scope === READ_SCOPE.STARRED}
        onPress={() => {
          onScope(READ_SCOPE.STARRED)
        }}
      >
        <Star size={16} strokeWidth={STROKE} />
      </IconBtn>
    </div>
  )
}

interface RightProps {
  readonly showReader: boolean
  readonly dockOpen: boolean
  readonly cleanOn: boolean
  readonly cleanReady: boolean
  readonly bilingual: boolean
  readonly transErr: boolean
  readonly starred: boolean
  readonly typeOpen: boolean
  readonly onClean: () => void
  readonly onTrans: () => void
  readonly onType: () => void
  readonly onStar: () => void
  readonly onDock: () => void
}

function RightCluster(props: RightProps): ReactElement {
  return (
    <div className="topbar-right">
      {props.showReader ? <AiBtns props={props} /> : null}
      <IconBtn label="Appearance" pressed={props.typeOpen} onPress={props.onType}>
        <span className="aa-glyph" aria-hidden="true">Aa</span>
      </IconBtn>
      {props.showReader ? <EndBtns props={props} /> : null}
    </div>
  )
}

function AiBtns({ props }: { readonly props: RightProps }): ReactElement {
  return (
    <>
      <IconBtn label="Clean" keycap="C" pressed={props.cleanOn} className={props.cleanReady ? GLEAM_CLS : undefined} onPress={props.onClean}>
        <Sparkles size={19} strokeWidth={STROKE} />
      </IconBtn>
      <IconBtn label="Translate" keycap="T" pressed={props.bilingual} onPress={props.onTrans}>
        <Languages size={19} strokeWidth={STROKE} />
        {props.transErr ? <span className="danger-dot" /> : null}
      </IconBtn>
    </>
  )
}

function EndBtns({ props }: { readonly props: RightProps }): ReactElement {
  return (
    <>
      <IconBtn label="Star" keycap="*" pressed={props.starred} onPress={props.onStar}>
        <Star size={19} strokeWidth={STROKE} fill={props.starred ? FILL_CUR : FILL_NONE} />
      </IconBtn>
      <IconBtn label="Board dock" keycap="⌘\" pressed={props.dockOpen} className="dock-btn hide-mobile" onPress={props.onDock}>
        <PanelRight size={19} strokeWidth={STROKE} />
      </IconBtn>
    </>
  )
}
