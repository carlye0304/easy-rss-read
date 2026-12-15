import type { ReactElement } from 'react'
import type { ArtDetail } from '@easy-rss/shared'
import { ArticleHead } from '@/components/reader/ArticleHead'
import { WidthRail } from '@/components/reader/WidthRail'
import { ArticleGuideEnd } from '@/components/tutor/ArticleGuide'
import { setPrefs, useApp } from '@/store/app-store'
import { fetchNextStep, relayNextStep, useTutor } from '@/store/tutor-store'

export function ReaderGuideTop({ detail }: { readonly detail: ArtDetail }): ReactElement {
  const app = useApp()
  return (
    <>
      <WidthRail
        width={app.prefs.readerWidth}
        onCommit={(readerWidth) => { setPrefs({ readerWidth }) }}
      />
      <ArticleHead detail={detail} now={Date.now()} />
    </>
  )
}

export function ReaderGuideEnd({ articleId }: { readonly articleId: string }): ReactElement | null {
  const tutor = useTutor()
  const steps = tutor.view?.steps ?? []
  const idx = steps.findIndex((item) => item.articleId === articleId)
  const step = idx >= 0 ? steps[idx] : null
  const nextStep = idx >= 0 ? (steps[idx + 1] ?? null) : null
  const bid = tutor.view?.boardId ?? ''
  if (!step || !bid) {
    return null
  }
  return (
    <ArticleGuideEnd
      nextStep={nextStep}
      busy={tutor.busy}
      onCompleteNext={() => {
        if (nextStep) {
          void relayNextStep(bid, step.id, nextStep.articleId)
        }
      }}
      onFindMore={() => { void fetchNextStep(bid) }}
    />
  )
}
