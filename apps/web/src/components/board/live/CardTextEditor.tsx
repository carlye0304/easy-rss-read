import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import type { EditValues } from '@/components/board/NodeParts'

export interface CardTextEditorProps {
  readonly init: EditValues
  readonly onSave: (vals: EditValues) => void
  readonly onCancel: () => void
}

const KEY_ESC = 'Escape'
const KEY_ENTER = 'Enter'
const MAX_LEN = 400

// 无边框原地文本编辑器：与卡片最终显示共用同字号同尺寸，回车保存、失焦自动保存、Esc 取消
export function CardTextEditor({ init, onSave, onCancel }: CardTextEditorProps): ReactElement {
  const [text, setText] = useState(init.title)
  const areaRef = useRef<HTMLTextAreaElement | null>(null)
  const doneRef = useRef(false)

  useEffect(() => {
    const el = areaRef.current
    if (el) {
      el.focus()
      const end = el.value.length
      el.setSelectionRange(end, end)
    }
  }, [])

  const finish = (commit: boolean): void => {
    if (doneRef.current) {
      return
    }
    doneRef.current = true
    if (commit) {
      onSave({ title: text.trim(), note: init.note, tagColor: init.tagColor })
    } else {
      onCancel()
    }
  }

  return (
    <textarea
      ref={areaRef}
      rows={1}
      className="board-inline-input"
      data-content=""
      aria-label="Edit node text"
      maxLength={MAX_LEN}
      value={text}
      onChange={(ev) => setText(ev.target.value)}
      onBlur={() => finish(true)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onClick={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => _handleKey(ev, finish)}
    />
  )
}

function _handleKey(ev: KeyboardEvent<HTMLTextAreaElement>, finish: (commit: boolean) => void): void {
  ev.stopPropagation()
  if (ev.key === KEY_ESC) {
    ev.preventDefault()
    finish(false)
  } else if (ev.key === KEY_ENTER && !ev.shiftKey) {
    ev.preventDefault()
    finish(true)
  }
}
