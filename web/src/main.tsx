import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { actualizarSola } from './actualizar'
import { App } from './App'
import './index.css'
import { Toaster } from './toast'

// pide al navegador que no borre la despensa guardada cuando falte espacio
navigator.storage?.persist?.().catch(() => {})

actualizarSola()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Toaster />
  </StrictMode>,
)
