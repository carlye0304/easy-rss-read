import type { ReactElement, RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import type { NodeBox } from '@/domain/board'
import { GUIDE_AXIS } from '@/domain/tree/guides'
import type { GuideLine } from '@/domain/tree/guides'

export interface LiveRefs {
  readonly guidesRef: RefObject<SVGSVGElement | null>
  readonly boxRef: RefObject<HTMLDivElement | null>
  readonly sizeRef: RefObject<HTMLSpanElement | null>
}

const SVG_NS = 'http://www.w3.org/2000/svg'
const TAG_LINE = 'line'
const ATTR_CLASS = 'class'
const CLS_GUIDE = 'board-guide-line'
const ATTR_KIND = 'data-kind'
const ATTR_X1 = 'x1'
const ATTR_Y1 = 'y1'
const ATTR_X2 = 'x2'
const ATTR_Y2 = 'y2'
const PX = 'px'

// 常驻零 React 重渲染手势预览层：拖拽绘形、缩放轮廓、draw.io 对齐标线全部通过 ref 在 rAF 中直接更新
export function LiveOverlay({ refs }: { readonly refs: LiveRefs }): ReactElement {
  return (
    <>
      <svg ref={refs.guidesRef} className="live-guides" aria-hidden="true" />
      <div ref={refs.boxRef} className="live-box" hidden aria-hidden="true">
        <svg className="live-diamond" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon points="50,1.5 98.5,50 50,98.5 1.5,50" />
        </svg>
        <span ref={refs.sizeRef} className="live-size" />
      </div>
    </>
  )
}

export function showLiveBox(refs: LiveRefs, box: NodeBox, shape: NodeShape): void {
  const el = refs.boxRef.current
  if (!el) {
    return
  }
  el.hidden = false
  el.dataset.shape = shape
  el.style.transform = `translate3d(${String(Math.round(box.x))}${PX}, ${String(Math.round(box.y))}${PX}, 0)`
  el.style.width = `${String(Math.round(box.w))}${PX}`
  el.style.height = `${String(Math.round(box.h))}${PX}`
  if (refs.sizeRef.current) {
    refs.sizeRef.current.textContent = `${String(Math.round(box.w))} × ${String(Math.round(box.h))}`
  }
}

export function hideLiveBox(refs: LiveRefs): void {
  const el = refs.boxRef.current
  if (el) {
    el.hidden = true
  }
}

export function paintGuides(refs: LiveRefs, guides: readonly GuideLine[]): void {
  const svg = refs.guidesRef.current
  if (!svg) {
    return
  }
  _syncPool(svg, guides.length)
  for (let idx = 0; idx < guides.length; idx += 1) {
    const item = guides[idx]
    const node = svg.children[idx]
    if (item && node) {
      _setLine(node, item)
    }
  }
}

function _syncPool(svg: SVGSVGElement, need: number): void {
  while (svg.childElementCount > need) {
    svg.lastElementChild?.remove()
  }
  while (svg.childElementCount < need) {
    const line = document.createElementNS(SVG_NS, TAG_LINE)
    line.setAttribute(ATTR_CLASS, CLS_GUIDE)
    svg.appendChild(line)
  }
}

function _setLine(node: Element, item: GuideLine): void {
  const vert = item.axis === GUIDE_AXIS.X
  node.setAttribute(ATTR_KIND, item.kind)
  node.setAttribute(ATTR_X1, String(vert ? item.pos : item.from))
  node.setAttribute(ATTR_Y1, String(vert ? item.from : item.pos))
  node.setAttribute(ATTR_X2, String(vert ? item.pos : item.to))
  node.setAttribute(ATTR_Y2, String(vert ? item.to : item.pos))
}
