import type { ReactElement } from 'react'
import { RefreshCw } from 'lucide-react'
import { RssForm } from '@/components/chrome/RssForm'
import { runSync, submitConfig, useFeeds } from '@/store/feed-store'

const ICON_SZ = 14
const CLS_SPIN = 'spin'

export function RssSection(): ReactElement {
  const feeds = useFeeds()
  return (
    <section className="set-card" aria-label="FreshRSS">
      <div className="set-head-bar">
        <h2 className="set-head" data-content="settings">FreshRSS 订阅源</h2>
        <button
          type="button"
          className="set-save-btn"
          disabled={feeds.syncing}
          onClick={() => { void runSync() }}
          data-content="settings"
        >
          <RefreshCw size={ICON_SZ} className={feeds.syncing ? CLS_SPIN : undefined} aria-hidden="true" />
          立即同步
        </button>
      </div>
      <div className="set-rss-wrap">
        <RssForm
          config={feeds.config}
          saving={feeds.saving}
          error={feeds.configErr}
          onSubmit={(input) => { void submitConfig(input) }}
        />
      </div>
    </section>
  )
}
