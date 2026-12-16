import type { ReactElement } from 'react'
import { KeySheet } from '@/components/chrome/KeySheet'
import { TypePanel } from '@/components/chrome/TypePanel'
import { UndoPill } from '@/components/chrome/UndoPill'
import { shellAct } from '@/views/useShell'
import type { ShellModel } from '@/views/useShell'

export function ShellPopovers({ model }: { readonly model: ShellModel }): ReactElement {
  const { app } = model
  return (
    <>
      {shellAct.isTypeOpen(app.panel) ? (
        <>
          <div className="pop-backdrop" onClick={shellAct.closePanel} />
          <TypePanel
            fontSize={app.prefs.fontSize}
            readerWidth={app.prefs.readerWidth}
            font={app.prefs.font}
            theme={app.prefs.theme}
            canvasStyle={app.prefs.canvasStyle}
            onSize={(fontSize) => { shellAct.setPrefs({ fontSize }) }}
            onWidth={(readerWidth) => { shellAct.setPrefs({ readerWidth }) }}
            onFont={(font) => { shellAct.setPrefs({ font }) }}
            onTheme={(theme) => { shellAct.setPrefs({ theme }) }}
            onCanvasStyle={(canvasStyle) => { shellAct.setPrefs({ canvasStyle }) }}
            onOpenSettings={shellAct.openSettings}
          />
        </>
      ) : null}
      {model.keysOpen ? (
        <KeySheet onClose={() => { model.setKeysOpen(false) }} />
      ) : null}
      {app.undo ? <UndoPill label="Undo" onUndo={shellAct.runUndo} /> : null}
    </>
  )
}
