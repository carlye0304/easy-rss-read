import type { ReactElement } from 'react'
import { Grid3X3, PanelLeft, PanelRight, Sparkles } from 'lucide-react'
import { CANVAS_STYLE } from '@easy-rss/shared'
import { flipMapSide, setPrefs, useApp } from '@/store/app-store'
import { MAP_SIDE } from '@/util/split-pref'

const ICON_SZ = 15

export function CanvasSection(): ReactElement {
  const { prefs, mapSide } = useApp()
  return (
    <section className="set-card" aria-label="Canvas">
      <h2 className="set-head" data-content="settings">画布与分屏</h2>
      <StyleRow canvasStyle={prefs.canvasStyle} />
      <SideRow mapSide={mapSide} />
    </section>
  )
}

function StyleRow({ canvasStyle }: { readonly canvasStyle: typeof CANVAS_STYLE[keyof typeof CANVAS_STYLE] }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">画布风格</span>
      <div className="set-ctrl">
        <button
          type="button"
          className="set-seg-btn"
          aria-pressed={canvasStyle === CANVAS_STYLE.PAPER}
          onClick={() => { setPrefs({ canvasStyle: CANVAS_STYLE.PAPER }) }}
          data-content="settings"
        >
          <Sparkles size={ICON_SZ} aria-hidden="true" />
          暖纸
        </button>
        <button
          type="button"
          className="set-seg-btn"
          aria-pressed={canvasStyle === CANVAS_STYLE.BLUEPRINT}
          onClick={() => { setPrefs({ canvasStyle: CANVAS_STYLE.BLUEPRINT }) }}
          data-content="settings"
        >
          <Grid3X3 size={ICON_SZ} aria-hidden="true" />
          蓝图
        </button>
      </div>
    </div>
  )
}

function SideRow({ mapSide }: { readonly mapSide: typeof MAP_SIDE[keyof typeof MAP_SIDE] }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">脑图默认位置</span>
      <div className="set-ctrl">
        <button
          type="button"
          className="set-seg-btn"
          aria-pressed={mapSide === MAP_SIDE.LEFT}
          onClick={() => { if (mapSide !== MAP_SIDE.LEFT) { flipMapSide() } }}
          data-content="settings"
        >
          <PanelLeft size={ICON_SZ} aria-hidden="true" />
          左侧
        </button>
        <button
          type="button"
          className="set-seg-btn"
          aria-pressed={mapSide === MAP_SIDE.RIGHT}
          onClick={() => { if (mapSide !== MAP_SIDE.RIGHT) { flipMapSide() } }}
          data-content="settings"
        >
          <PanelRight size={ICON_SZ} aria-hidden="true" />
          右侧
        </button>
      </div>
    </div>
  )
}
