import { useEffect } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { redo, undo, useStore } from '../store'
import { Canvas } from './Canvas'
import { Dialogs, askSave } from './Dialogs'
import { Palette } from './Palette'
import { TopBar } from './TopBar'
import { WidgetMenu } from './WidgetMenu'
import { Windows } from './Windows'

export function App() {
  const toast = useStore(s => s.toast)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (useStore.getState().dialog) return
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 's') { e.preventDefault(); askSave(); return }
      if ((e.target as HTMLElement).matches('input:not([type=range]):not([type=checkbox]), textarea')) return
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      if (k === 'y') { e.preventDefault(); redo() }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return (
    <ReactFlowProvider>
      <TopBar />
      <main>
        <Palette />
        <div className="stage">
          <Canvas />
          <Windows />
          <div className="toast" role="status" aria-live="polite">{toast && <p key={toast.key}>{toast.text}</p>}</div>
        </div>
      </main>
      <WidgetMenu />
      <Dialogs />
    </ReactFlowProvider>
  )
}
