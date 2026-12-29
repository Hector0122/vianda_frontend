import { useSyncExternalStore } from 'react'

// `Toast.show({ type, text1 })` desde donde sea; <Toaster /> los muestra unos segundos.
type Item = { id: number; type: 'success' | 'error'; text1: string }

let items: Item[] = []
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
let siguiente = 0

export const Toast = {
  show({ type = 'success', text1 }: { type?: Item['type']; text1: string }) {
    const item = { id: siguiente++, type, text1 }
    // Solo el último, para no tapar la pantalla al tocar varias cosas; los errores sí se quedan.
    items = [...items.filter((i) => i.type === 'error'), item]
    avisar()
    setTimeout(() => {
      items = items.filter((i) => i !== item)
      avisar()
    }, 3000)
  },
}

export function Toaster() {
  const lista = useSyncExternalStore(
    (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
    () => items,
  )
  return (
    <div className="toasts" role="status" aria-live="polite">
      {lista.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.text1}
        </div>
      ))}
    </div>
  )
}
