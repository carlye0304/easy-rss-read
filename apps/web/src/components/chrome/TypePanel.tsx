import type { ReactElement } from 'react'
import { FONT_FACE, PREFS_BASE } from '@easy-rss/shared'
import type { FontFace, RssConfig, RssInput, ThemeMode } from '@easy-rss/shared'
import { RssForm } from '@/components/chrome/RssForm'
import { THEME_LABEL, THEME_LIST } from '@/domain/theme'

export interface TypePanelProps {
  readonly fontSize: number
  readonly font: FontFace
  readonly theme: ThemeMode
  readonly config: RssConfig | null
  readonly saving: boolean
  readonly configErr: boolean
  readonly onSize: (size: number) => void
  readonly onFont: (font: FontFace) => void
  readonly onTheme: (theme: ThemeMode) => void
  readonly onConfig: (input: RssInput) => void
}

const SIZE_STEP = 1

// Aa 排版与源连接面板：全部以字样和色点表达，零说明文字
export function TypePanel(props: TypePanelProps): ReactElement {
  return (
    <div className="type-pop pop" role="dialog" aria-label="Appearance">
      <SizeRow
        fontSize={props.fontSize}
        onSize={props.onSize}
      />
      <FaceRow font={props.font} onFont={props.onFont} />
      <ThemeRow theme={props.theme} onTheme={props.onTheme} />
      <RssForm
        config={props.config}
        saving={props.saving}
        error={props.configErr}
        onSubmit={props.onConfig}
      />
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
        onClick={() => {
          onSize(Math.max(PREFS_BASE.FONT_MIN, fontSize - SIZE_STEP))
        }}
      >
        <span className="size-sm" aria-hidden="true">A</span>
      </button>
      <span className="size-num">{fontSize}</span>
      <button
        type="button"
        aria-label="Larger font"
        disabled={fontSize >= PREFS_BASE.FONT_MAX}
        onClick={() => {
          onSize(Math.min(PREFS_BASE.FONT_MAX, fontSize + SIZE_STEP))
        }}
      >
        <span className="size-lg" aria-hidden="true">A</span>
      </button>
    </div>
  )
}

function FaceRow({
  font,
  onFont,
}: {
  readonly font: FontFace
  readonly onFont: (font: FontFace) => void
}): ReactElement {
  return (
    <div className="type-row">
      <button
        type="button"
        aria-label="Serif"
        aria-pressed={font === FONT_FACE.SERIF}
        className="face-btn face-serif"
        onClick={() => {
          onFont(FONT_FACE.SERIF)
        }}
      >
        <span aria-hidden="true">Aa</span>
      </button>
      <button
        type="button"
        aria-label="Sans"
        aria-pressed={font === FONT_FACE.SANS}
        className="face-btn face-sans"
        onClick={() => {
          onFont(FONT_FACE.SANS)
        }}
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
  readonly onTheme: (theme: ThemeMode) => void
}): ReactElement {
  return (
    <div className="type-row">
      {THEME_LIST.map((item) => (
        <button
          key={item}
          type="button"
          aria-label={THEME_LABEL[item]}
          aria-pressed={theme === item}
          className="swatch-btn"
          onClick={() => {
            onTheme(item)
          }}
        >
          <span className="swatch" data-swatch={item} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
