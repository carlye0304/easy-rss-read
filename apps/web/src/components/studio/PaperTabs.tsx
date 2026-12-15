import { useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { Plus, X } from 'lucide-react'
import type { BoardArt } from '@easy-rss/shared'

export interface PaperTabsProps {
  readonly articles: readonly BoardArt[]
  readonly activeId: string | null
  readonly pickerOpen: boolean
  readonly onSelect: (articleId: string) => void
  readonly onDrop: (articleId: string) => void
  readonly onReorder: (fromId: string, toId: string) => void
  readonly onTogglePicker: () => void
}

interface TabRowProps {
  readonly art: BoardArt
  readonly active: boolean
  readonly dragging: boolean
  readonly onSelect: (id: string) => void
  readonly onDrop: (id: string) => void
  readonly onDragStart: () => void
  readonly onDragEnd: () => void
  readonly onDropOver: () => void
}

const PROP_C = '--c'
const STROKE = 1.75

// 学习集多文章纸质标签带：活动签与正文纸页同底消缝，右侧加号独立留在卷轴外
export function PaperTabs({
  articles,
  activeId,
  pickerOpen,
  onSelect,
  onDrop,
  onReorder,
  onTogglePicker,
}: PaperTabsProps): ReactElement {
  const [dragId, setDragId] = useState<string | null>(null)
  return (
    <div className="tabbar">
      <div className="tabs-scroll" role="tablist" aria-label="Study set articles">
        {articles.map((art) => (
          <PaperTabItem
            key={art.id}
            art={art}
            active={art.id === activeId}
            dragging={art.id === dragId}
            onSelect={onSelect}
            onDrop={onDrop}
            onDragStart={() => { setDragId(art.id) }}
            onDragEnd={() => { setDragId(null) }}
            onDropOver={() => {
              if (dragId && dragId !== art.id) {
                onReorder(dragId, art.id)
              }
              setDragId(null)
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="tab-add"
        aria-label="Add article"
        title="Add article"
        aria-pressed={pickerOpen}
        onClick={onTogglePicker}
      >
        <Plus size={18} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </div>
  )
}

function PaperTabItem(props: TabRowProps): ReactElement {
  const { art, active, dragging } = props
  return (
    <div
      className="paper-tab"
      data-active={active || undefined}
      data-drag={dragging || undefined}
      style={_tabStyle(art.color)}
      draggable
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      onDragOver={(ev) => { ev.preventDefault() }}
      onDrop={props.onDropOver}
    >
      <button
        type="button"
        role="tab"
        className="tab-hit"
        aria-selected={active}
        aria-label={art.title}
        title={art.title}
        onClick={() => { props.onSelect(art.id) }}
      >
        <span className="ell" data-content="title">{art.title}</span>
        {art.count > 0 ? <b className="tab-count">{art.count}</b> : null}
      </button>
      <button
        type="button"
        className="tab-close"
        aria-label="Remove article"
        title="Remove article"
        onClick={() => { props.onDrop(art.id) }}
      >
        <X size={13} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  )
}

function _tabStyle(color: string): CSSProperties {
  const style: CSSProperties & Record<string, string> = {
    [PROP_C]: color,
  }
  return style
}
