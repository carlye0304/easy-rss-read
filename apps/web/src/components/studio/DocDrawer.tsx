import type { CSSProperties, ReactElement } from 'react'
import { Check, Plus, X } from 'lucide-react'
import type { BoardArt } from '@easy-rss/shared'

export interface DocDrawerProps {
  readonly articles: readonly BoardArt[]
  readonly activeId: string | null
  readonly onSelect: (articleId: string) => void
  readonly onDrop: (articleId: string) => void
  readonly onAdd: () => void
  readonly onClose: () => void
}

const PROP_C = '--c'
const STROKE = 1.75

// 学习集内多文章切换弹层：收进顶栏，不占用阅读区垂直高度
export function DocDrawer(props: DocDrawerProps): ReactElement {
  return (
    <>
      <div className="pop-backdrop" onClick={props.onClose} />
      <div className="pop picker doc-pop" role="menu" aria-label="Study set articles">
        {props.articles.map((art) => (
          <DocRow
            key={art.id}
            art={art}
            active={art.id === props.activeId}
            onSelect={() => {
              props.onClose()
              props.onSelect(art.id)
            }}
            onDrop={() => { props.onDrop(art.id) }}
          />
        ))}
        <button
          type="button"
          role="menuitem"
          aria-label="Add article"
          className="picker-new"
          onClick={() => {
            props.onClose()
            props.onAdd()
          }}
        >
          <Plus size={16} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}

function DocRow({
  art,
  active,
  onSelect,
  onDrop,
}: {
  readonly art: BoardArt
  readonly active: boolean
  readonly onSelect: () => void
  readonly onDrop: () => void
}): ReactElement {
  return (
    <div className="doc-row" data-active={active || undefined}>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={active}
        className="doc-pick"
        onClick={onSelect}
      >
        <i className="dot" style={_dotStyle(art.color)} aria-hidden="true" />
        <span className="ell" data-content="title">{art.title}</span>
        {art.count > 0 ? <b className="tab-count">{art.count}</b> : null}
        {active ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : null}
      </button>
      <button
        type="button"
        className="doc-drop"
        aria-label="Remove article"
        onClick={onDrop}
      >
        <X size={13} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </div>
  )
}

function _dotStyle(color: string): CSSProperties {
  const style: CSSProperties & Record<string, string> = { [PROP_C]: color }
  return style
}
