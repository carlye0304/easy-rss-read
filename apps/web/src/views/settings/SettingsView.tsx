import type { ReactElement } from 'react'
import { ArrowLeft } from 'lucide-react'
import { closeSettings } from '@/store/app-store'
import { AiSection } from '@/views/settings/AiSection'
import { ReadSection } from '@/views/settings/ReadSection'
import { RssSection } from '@/views/settings/RssSection'
import '@/styles/settings.css'

const BACK_ICON = 20
const STROKE = 1.75

export function SettingsView(): ReactElement {
  return (
    <div className="set-page">
      <header className="topline set-top">
        <button type="button" className="set-back" aria-label="Back" onClick={closeSettings}>
          <ArrowLeft size={BACK_ICON} strokeWidth={STROKE} aria-hidden="true" />
        </button>
        <h1 className="set-title" data-content="settings">设置</h1>
      </header>
      <div className="set-scroll">
        <div className="set-col">
          <ReadSection />
          <AiSection />
          <RssSection />
        </div>
      </div>
    </div>
  )
}
