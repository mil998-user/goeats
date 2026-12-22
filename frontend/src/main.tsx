import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/brand.css'
import './index.css'
import './styles/motion.css'
import './styles/panel.css'
import './styles/anim.css'
import App from './App.tsx'
import { applyTheme } from './utils/theme'

// Letra de la pantalla antes de pintar
applyTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
