import type { ReactElement } from 'react'
import { Grid3X3, Settings, Sparkles } from 'lucide-react'
import { CANVAS_STYLE, FONT_FACE, PREFS_BASE } from '@easy-rss/shared'
import type { CanvasStyle, FontFace, ThemeMode } from '@easy-rss/shared'
import { THEME_LABEL, THEME_LIST } from '@/domain/theme'

export interface TypePanelProps {
  readonly fontSize: number
  readonly readerWidth: number
  readonly font: FontFace
  readonly theme: ThemeMode
  readonly canvasStyle: CanvasStyle
  readonly onSize: (size: number) => void
  readonly onWidth: (width: number) => void
  readonly onFont: (font: FontFace) => void
  readonly onTheme: (theme: ThemeMode) => void
  readonly onCanvasStyle: (style: CanvasStyle) => void
  readonly onOpenSettings: () => void
}

const SIZE_STEP = 1
const STYLE_ICON = 15
const WIDTH_PRESETS: readonly { readonly px: number; readonly cls: string; readonly label: string }[] = Object.freeze([
  { px: 600, cls: 'w-sm', label: 'Narrow width' },
  { px: 680, cls: 'w-md', label: 'Standard width' },
  { px: 860, cls: 'w-lg', label: 'Wide width' },
])

// Aa 快速阅读外观面板：仅保留字号、宽窄、字体、主题与画布风格；其余合并进独立设置页
export function TypePanel(props: TypePanelProps): ReactElement {
  return (
    <div className="type-pop pop" role="dialog" aria-label="Appearance">
      <SizeRow fontSize={props.fontSize} onSize={props.onSize} />
      <WidthRow width={props.readerWidth} onWidth={props.onWidth} />
      <FaceRow font={props.font} onFont={props.onFont} />
      <ThemeRow theme={props.theme} onTheme={props.onTheme} />
      <CanvasRow style={props.canvasStyle} onStyle={props.onCanvasStyle} onSettings={props.onOpenSettings} />
    </div>
  )
}

function SizeRow({
  fontSize,
  onSize,
}: {
  readonly fontSize: number
  readonly onSize: (size: number) => void
}): ReactElement {
  return (
    <div className="type-row">
      <button
        type="button"
        aria-label="Smaller font"
        disabled={fontSize <= PREFS_BASE.FONT_MIN}
        onClick={() => { onSize(Math.max(PREFS_BASE.FONT_MIN, fontSize - SIZE_STEP)) }}
      >
        <span className="size-sm" aria-hidden="true">A</span>
      </button>
      <span className="size-val" aria-live="polite">{fontSize}</span>
      <button
        type="button"
        aria-label="Larger font"
        disabled={fontSize >= PREFS_BASE.FONT_MAX}
        onClick={() => { onSize(Math.min(PREFS_BASE.FONT_MAX, fontSize + SIZE_STEP)) }}
      >
        <span className="size-lg" aria-hidden="true">A</span>
      </button>
    </div>
  )
}

function WidthRow({
  width,
  onWidth,
}: {
  readonly width: number
  readonly onWidth: (next: number) => void
}): ReactElement {
  const nearest = _nearestWidth(width)
  return (
    <div className="type-row">
      {WIDTH_PRESETS.map((item) => (
        <button
          key={item.px}
          type="button"
          aria-label={item.label}
          title={item.label}
          aria-pressed={nearest === item.px}
          className="face-btn width-btn"
          onClick={() => { onWidth(item.px) }}
        >
          <span className={`width-bars ${item.cls}`} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
      ))}
    </div>
  )
}

function FaceRow({
  font,
  onFont,
}: {
  readonly font: FontFace
  readonly onFont: (next: FontFace) => void
}): ReactElement {
  return (
    <div className="type-row">
      <button
        type="button"
        aria-label="Serif font"
        aria-pressed={font === FONT_FACE.SERIF}
        className="face-btn face-serif"
        onClick={() => { onFont(FONT_FACE.SERIF) }}
      >
        <span aria-hidden="true">Aa</span>
      </button>
      <button
        type="button"
        aria-label="Sans font"
        aria-pressed={font === FONT_FACE.SANS}
        className="face-btn face-sans"
        onClick={() => { onFont(FONT_FACE.SANS) }}
      >
        <span aria-hidden="true">Aa</span>
      </button>
    </div>
  )
}

function ThemeRow({
  theme,
  onTheme,
}: {
  readonly theme: ThemeMode
  readonly onTheme: (next: ThemeMode) => void
}): ReactElement {
  return (
    <div className="swatch-row">
      {THEME_LIST.map((item) => (
        <button
          key={item}
          type="button"
          aria-label={THEME_LABEL[item]}
          aria-pressed={theme === item}
          className="swatch-btn"
          onClick={() => { onTheme(item) }}
        >
          <span className="swatch" data-swatch={item} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

function CanvasRow({
  style,
  onStyle,
  onSettings,
}: {
  readonly style: CanvasStyle
  readonly onStyle: (next: CanvasStyle) => void
  readonly onSettings: () => void
}): ReactElement {
  return (
    <div className="type-row">
      <button
        type="button"
        aria-label="Paper canvas"
        title="Paper canvas"
        aria-pressed={style === CANVAS_STYLE.PAPER}
        className="face-btn"
        onClick={() => { onStyle(CANVAS_STYLE.PAPER) }}
      >
        <Sparkles size={STYLE_ICON} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Blueprint canvas"
        title="Blueprint canvas"
        aria-pressed={style === CANVAS_STYLE.BLUEPRINT}
        className="face-btn"
        onClick={() => { onStyle(CANVAS_STYLE.BLUEPRINT) }}
      >
        <Grid3X3 size={STYLE_ICON} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="All settings"
        title="Settings"
        className="face-btn"
        onClick={onSettings}
      >
        <Settings size={STYLE_ICON} aria-hidden="true" />
      </button>
    </div>
  )
}

function _nearestWidth(width: number): number {
  let best = WIDTH_PRESETS[0]!.px
  let diff = Math.abs(width - best)
  for (const item of WIDTH_PRESETS) {
    const cur = Math.abs(width - item.px)
    if (cur < diff) {
      best = item.px
      diff = cur
    }
  }
  return best
}
