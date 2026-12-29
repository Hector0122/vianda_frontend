import { useSyncExternalStore } from 'react'

// Rutas con URL de verdad (se pueden recargar y el botón atrás de Android
// funciona), sin librería: history.pushState + popstate. Igual que veya.
export type Ruta = '/' | '/cocinar' | '/guardadas' | '/perfil'

const leer = (): Ruta => (location.pathname === '/cocinar' || location.pathname === '/guardadas' || location.pathname === '/perfil' ? location.pathname : '/')

const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())

function navigate(r: Ruta) {
  history.pushState(null, '', r)
  scrollTo(0, 0)
  avisar()
}

export function useRuta(): Ruta {
  return useSyncExternalStore((f) => {
    oyentes.add(f)
    addEventListener('popstate', f)
    return () => {
      oyentes.delete(f)
      removeEventListener('popstate', f)
    }
  }, leer)
}

/** Props de un <a> que navega dentro de la app (y deja abrir en otra pestaña con Ctrl/⌘). */
export function enlace(r: Ruta) {
  return {
    href: r,
    onClick: (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; button: number; preventDefault: () => void }) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
      e.preventDefault()
      navigate(r)
    },
  }
}
