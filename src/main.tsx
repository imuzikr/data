import { createRoot } from 'react-dom/client'
import '@xyflow/react/dist/base.css'
import './widget-kit/widgets.css'
import './style.css'
import { start } from './store'
import { App } from './ui/App'

void start()
createRoot(document.getElementById('root')!).render(<App />)
