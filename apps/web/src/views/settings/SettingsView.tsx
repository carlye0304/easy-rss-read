import { useState } from 'react'
import type { ReactElement } from 'react'
import { ArrowLeft, BookOpenText, Network, Rss, Sparkles } from 'lucide-react'
import { closeSettings } from '@/store/app-store'
import { AiSection } from '@/views/settings/AiSection'
import { CanvasSection } from '@/views/settings/CanvasSection'
import { ReadSection } from '@/views/settings/ReadSection'
import { RssSection } from '@/views/settings/RssSection'

const SET_TAB = Object.freeze({
  READ: 'read',
  CANVAS: 'canvas',
  AI: 'ai',
  RSS: 'rss',
} as const)

type SetTab = (typeof SET_TAB)[keyof typeof SET_TAB]

interface NavItem {
  readonly id: SetTab
  readonly label: string
  readonly Icon: typeof BookOpenText
}

const NAV_ITEMS: readonly NavItem[] = Object.freeze([
  { id: SET_TAB.READ, label: '阅读与排版', Icon: BookOpenText },
  { id: SET_TAB.CANVAS, label: '画布与分屏', Icon: Network },
  { id: SET_TAB.AI, label: 'AI 模型', Icon: Sparkles },
  { id: SET_TAB.RSS, label: '订阅源', Icon: Rss },
])

const BACK_ICON = 20
const NAV_ICON = 16
const STROKE = 1.75
const ARIA_PAGE = 'page'

export function SettingsView(): ReactElement {
  const [tab, setTab] = useState<SetTab>(SET_TAB.READ)
  return (
    <div className="set-page">
      <header className="topline set-top">
        <button type="button" className="set-back" aria-label="Back" onClick={closeSettings}>
          <ArrowLeft size={BACK_ICON} strokeWidth={STROKE} aria-hidden="true" />
        </button>
        <h1 className="set-title" data-content="settings">设置</h1>
      </header>
      <div className="set-layout">
        <nav className="set-nav" aria-label="Settings sections">
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="set-nav-btn"
              aria-current={tab === id ? ARIA_PAGE : undefined}
              onClick={() => { setTab(id) }}
              data-content="settings"
            >
              <Icon size={NAV_ICON} strokeWidth={STROKE} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="set-main">
          <div className="set-pane">
            <ActivePane tab={tab} />
          </div>
        </div>
      </div>
    </div>
  )
}

function ActivePane({ tab }: { readonly tab: SetTab }): ReactElement {
  if (tab === SET_TAB.CANVAS) {
    return <CanvasSection />
  }
  if (tab === SET_TAB.AI) {
    return <AiSection />
  }
  if (tab === SET_TAB.RSS) {
    return <RssSection />
  }
  return <ReadSection />
}
