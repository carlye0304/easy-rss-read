import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/App'
import { registerWorker } from '@/util/pwa'
import '@/styles/tokens.css'
import '@/styles/base.css'
import '@/styles/motion.css'
import '@/styles/chrome.css'
import '@/styles/studio/studio.css'
import '@/styles/reader.css'
import '@/styles/review.css'
import '@/styles/board-all.css'

const ROOT_SELECTOR = '#root'

const rootEl = document.querySelector(ROOT_SELECTOR)
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
registerWorker()
