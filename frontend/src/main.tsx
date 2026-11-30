import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/brand.css'
import './index.css'
import './styles/motion.css'
import './styles/panel.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
