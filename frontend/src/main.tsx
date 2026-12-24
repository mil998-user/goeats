import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/brand.css'
import './index.css'
import './styles/motion.css'
import './styles/panel.css'
import './styles/anim.css'
import './styles/app.css'
import App from './App.tsx'
import { IS_APP } from './platform/app'
import { applyTheme } from './utils/theme'

// Letra de la pantalla antes de pintar
applyTheme()

const AppStart = IS_APP ? lazy(() => import('./platform/AppStart').then((m) => ({ default: m.AppStart }))) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {AppStart ? <Suspense><AppStart><App /></AppStart></Suspense> : <App />}
  </StrictMode>,
)
