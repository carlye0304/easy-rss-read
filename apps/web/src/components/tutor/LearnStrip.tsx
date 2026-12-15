import { useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'

export interface LearnStripProps {
  readonly busy: boolean
  readonly onStart: (topic: string) => void
}

const STROKE = 1.7
const INPUT_HINT = '想学什么？例如 AI Agents、Rust 异步…'
const QUICK_TOPICS: readonly string[] = Object.freeze([
  'AI Agents',
  'Rust Async',
  'Distributed Systems',
])

// 书架上的无打断「起念纸带」：自然融入暖纸书架，输入回车或点词直接展开活扉页
export function LearnStrip({ busy, onStart }: LearnStripProps): ReactElement {
  const [topic, setTopic] = useState('')
  const submit = (ev: FormEvent): void => {
    ev.preventDefault()
    const clean = topic.trim()
    if (clean && !busy) {
      setTopic('')
      onStart(clean)
    }
  }

  return (
    <div className="learn-strip" data-content="tutor">
      <form className="learn-bar" onSubmit={submit}>
        <Sparkles size={16} strokeWidth={STROKE} className="learn-spark" aria-hidden="true" />
        <input
          data-content="tutor"
          aria-label="Learn topic"
          placeholder={INPUT_HINT}
          maxLength={80}
          value={topic}
          disabled={busy}
          onChange={(ev) => { setTopic(ev.target.value) }}
        />
        <div className="learn-seeds">
          {QUICK_TOPICS.map((item) => (
            <button
              key={item}
              type="button"
              className="learn-seed"
              disabled={busy}
              onClick={() => { onStart(item) }}
            >
              <span>{item}</span>
            </button>
          ))}
        </div>
        <button
          type="submit"
          className="learn-submit"
          aria-label="Start topic"
          disabled={busy || !topic.trim()}
        >
          <ArrowRight size={15} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </form>
    </div>
  )
}
