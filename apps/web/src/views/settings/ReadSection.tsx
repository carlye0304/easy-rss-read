import type { ReactElement } from 'react'
import { Grid3X3, PanelLeft, PanelRight, Sparkles } from 'lucide-react'
import { CANVAS_STYLE, FONT_FACE, PREFS_BASE } from '@easy-rss/shared'
import type { CanvasStyle, FontFace, ThemeMode } from '@easy-rss/shared'
import { THEME_LABEL, THEME_LIST } from '@/domain/theme'
import { flipMapSide, setPrefs, useApp } from '@/store/app-store'
import { MAP_SIDE } from '@/util/split-pref'
import type { MapSide } from '@/util/split-pref'

const ICON_SZ = 15
const WIDTH_STEP = 20
const SIZE_STEP = 1

export function ReadSection(): ReactElement {
  const { prefs, mapSide } = useApp()
  return (
    <section className="set-card" aria-label="Reading">
      <h2 className="set-head" data-content="settings">阅读与画布</h2>
      <SizeRow fontSize={prefs.fontSize} />
      <WidthRow readerWidth={prefs.readerWidth} />
      <FaceRow font={prefs.font} />
      <ThemeRow theme={prefs.theme} />
      <StyleRow canvasStyle={prefs.canvasStyle} />
      <SideRow mapSide={mapSide} />
      <ToggleRow label="词组预划分" on={prefs.phraseChunk} onToggle={(v) => { setPrefs({ phraseChunk: v }) }} />
      <ToggleRow label="自动 AI 清洗" on={prefs.autoClean} onToggle={(v) => { setPrefs({ autoClean: v }) }} />
      <ToggleRow label="默认双语对照" on={prefs.bilingual} onToggle={(v) => { setPrefs({ bilingual: v }) }} />
      <ToggleRow label="查词自动发音" on={prefs.autoSpeak} onToggle={(v) => { setPrefs({ autoSpeak: v }) }} />
    </section>
  )
}

function SizeRow({ fontSize }: { readonly fontSize: number }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">字号</span>
      <div className="set-ctrl">
        <button
          type="button"
          className="set-chip"
          aria-label="Smaller font"
          disabled={fontSize <= PREFS_BASE.FONT_MIN}
          onClick={() => { setPrefs({ fontSize: Math.max(PREFS_BASE.FONT_MIN, fontSize - SIZE_STEP) }) }}
        >
          −
        </button>
        <span className="set-num" data-content="settings">{`${String(fontSize)}px`}</span>
        <button
          type="button"
          className="set-chip"
          aria-label="Larger font"
          disabled={fontSize >= PREFS_BASE.FONT_MAX}
          onClick={() => { setPrefs({ fontSize: Math.min(PREFS_BASE.FONT_MAX, fontSize + SIZE_STEP) }) }}
        >
          +
        </button>
      </div>
    </div>
  )
}

function WidthRow({ readerWidth }: { readonly readerWidth: number }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">阅读区宽度</span>
      <div className="set-ctrl set-slider-wrap">
        <input
          type="range"
          className="set-range"
          aria-label="Reader width"
          min={PREFS_BASE.WIDTH_MIN}
          max={PREFS_BASE.WIDTH_MAX}
          step={WIDTH_STEP}
          value={readerWidth}
          onChange={(ev) => { setPrefs({ readerWidth: Number(ev.target.value) }) }}
        />
        <span className="set-num" data-content="settings">{`${String(readerWidth)}px`}</span>
      </div>
    </div>
  )
}

function FaceRow({ font }: { readonly font: FontFace }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">字体</span>
      <div className="set-ctrl">
        <button
          type="button"
          className="set-seg-btn face-serif"
          aria-pressed={font === FONT_FACE.SERIF}
          onClick={() => { setPrefs({ font: FONT_FACE.SERIF }) }}
          data-content="settings"
        >
          衬线
        </button>
        <button
          type="button"
          className="set-seg-btn face-sans"
          aria-pressed={font === FONT_FACE.SANS}
          onClick={() => { setPrefs({ font: FONT_FACE.SANS }) }}
          data-content="settings"
        >
          无衬线
        </button>
      </div>
    </div>
  )
}

function ThemeRow({ theme }: { readonly theme: ThemeMode }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">主题</span>
      <div className="set-ctrl">
        {THEME_LIST.map((item) => (
          <button
            key={item}
            type="button"
            className="swatch-btn"
            aria-label={THEME_LABEL[item]}
            aria-pressed={theme === item}
            onClick={() => { setPrefs({ theme: item }) }}
          >
            <span className="swatch" data-swatch={item} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}

function StyleRow({ canvasStyle }: { readonly canvasStyle: CanvasStyle }): ReactElement {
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

function SideRow({ mapSide }: { readonly mapSide: MapSide }): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">脑图位置</span>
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

function ToggleRow({
  label,
  on,
  onToggle,
}: {
  readonly label: string
  readonly on: boolean
  readonly onToggle: (next: boolean) => void
}): ReactElement {
  return (
    <div className="set-row">
      <span className="set-lbl" data-content="settings">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        className="set-switch"
        onClick={() => { onToggle(!on) }}
      >
        <i />
      </button>
    </div>
  )
}
