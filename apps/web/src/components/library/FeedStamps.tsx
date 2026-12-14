import { useMemo } from 'react'
import type { ReactElement } from 'react'
import { X } from 'lucide-react'
import type { Feed } from '@easy-rss/shared'

export interface FeedStampsProps {
  readonly feeds: readonly Feed[]
  readonly activeId: string | null
  readonly onSelect: (feedId: string | null) => void
}

const WORD_SPLIT_RE = /[\s\-_/·|]+/
const CLEAN_HEAD_RE = /^[^A-Za-z0-9\u4e00-\u9fff]+/

// 订阅源圆章筛选栏：首字母重复时自动升级为双字符缩写区分
export function FeedStamps({ feeds, activeId, onSelect }: FeedStampsProps): ReactElement {
  const active = activeId ? feeds.find((item) => item.id === activeId) : undefined
  const codes = useMemo(() => _stampCodes(feeds), [feeds])
  return (
    <div className="stamps-zone">
      <div className="stamps-row" role="toolbar" aria-label="Feeds">
        {feeds.map((feed) => (
          <StampBtn
            key={feed.id}
            feed={feed}
            code={codes.get(feed.id) ?? ''}
            pressed={feed.id === activeId}
            onSelect={onSelect}
          />
        ))}
      </div>
      {active ? (
        <div className="active-feed">
          <span
            className="feed-dot"
            style={{ background: active.color }}
            aria-hidden="true"
          />
          <span className="active-feed-name" data-content="feed">{active.title}</span>
          <button
            type="button"
            className="clear-feed"
            aria-label="Clear feed filter"
            onClick={() => {
              onSelect(null)
            }}
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>
      ) : null}
    </div>
  )
}

function StampBtn({
  feed,
  code,
  pressed,
  onSelect,
}: {
  readonly feed: Feed
  readonly code: string
  readonly pressed: boolean
  readonly onSelect: (id: string) => void
}): ReactElement {
  return (
    <button
      type="button"
      className="stamp-btn"
      aria-label={feed.title}
      aria-pressed={pressed}
      title={feed.title}
      onClick={() => {
        onSelect(feed.id)
      }}
    >
      <span
        className="stamp"
        data-two={code.length > 1 || undefined}
        style={{ color: feed.color, borderColor: feed.color }}
        data-content="stamp"
      >
        {code}
      </span>
    </button>
  )
}

function _stampCodes(feeds: readonly Feed[]): ReadonlyMap<string, string> {
  const counts = new Map<string, number>()
  const heads = new Map<string, string>()
  const names = new Map<string, string>()
  for (const [idx, feed] of feeds.entries()) {
    const label = _feedName(feed, idx)
    names.set(feed.id, label)
    const clean = label.replace(CLEAN_HEAD_RE, '').trim()
    const head = (Array.from(clean)[0] ?? String(idx + 1)).toUpperCase()
    heads.set(feed.id, head)
    counts.set(head, (counts.get(head) ?? 0) + 1)
  }
  const used = new Set<string>()
  const out = new Map<string, string>()
  for (const [idx, feed] of feeds.entries()) {
    const head = heads.get(feed.id) ?? String(idx + 1)
    if ((counts.get(head) ?? 0) <= 1) {
      used.add(head)
      out.set(feed.id, head)
      continue
    }
    const pair = _twoCharCode(names.get(feed.id) ?? '', head, used)
    used.add(pair)
    out.set(feed.id, pair)
  }
  return out
}

function _feedName(feed: Feed, idx: number): string {
  if (feed.title.trim()) {
    return feed.title.trim()
  }
  const raw = feed.siteUrl || feed.url
  try {
    return new URL(raw).hostname.replace(/^www\./, '')
  } catch {
    return String(idx + 1)
  }
}

function _twoCharCode(title: string, head: string, used: ReadonlySet<string>): string {
  const clean = title.replace(CLEAN_HEAD_RE, '').trim()
  const words = clean.split(WORD_SPLIT_RE).filter(Boolean)
  const secondWordChar = words[1] ? Array.from(words[1])[0] : undefined
  if (secondWordChar) {
    const candidate = `${head}${secondWordChar.toUpperCase()}`
    if (!used.has(candidate)) {
      return candidate
    }
  }
  const chars = Array.from(clean)
  for (let idx = 1; idx < chars.length; idx += 1) {
    const ch = chars[idx]
    if (ch && ch.trim()) {
      const candidate = `${head}${ch}`
      if (!used.has(candidate)) {
        return candidate
      }
    }
  }
  return head
}
