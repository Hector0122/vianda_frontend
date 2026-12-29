import { mdiAccount, mdiFridgeOutline, mdiSilverwareForkKnife } from '@mdi/js'
import { useEffect } from 'react'
import { intentar, Spinner } from './components'
import { Icon } from './Icon'
import { useLlave } from './llave'
import { enlace, useRuta, type Ruta } from './router'
import { Cocinar } from './screens/Cocinar'
import { Despensa } from './screens/Despensa'
import { Llave } from './screens/Llave'
import { Perfil } from './screens/Perfil'
import { refrescar, useEstado } from './store'

const TABS: { ruta: Ruta; label: string; icon: string }[] = [
  { ruta: '/', label: 'Despensa', icon: mdiFridgeOutline },
  { ruta: '/cocinar', label: '¿Qué cocino?', icon: mdiSilverwareForkKnife },
  { ruta: '/perfil', label: 'Perfil', icon: mdiAccount },
]

export function App() {
  const llave = useLlave()
  const ruta = useRuta()
  const { datos, sinSenal } = useEstado()

  useEffect(() => {
    if (llave) void intentar(refrescar())
  }, [llave])

  if (!llave) return <Llave />
  return (
    <div className="app">
      <nav className="tabs" aria-label="Secciones">
        <span className="marca display">
          <img src="/icono-192.png" alt="" width={28} height={28} /> Vianda
        </span>
        {TABS.map((t) => (
          <a key={t.ruta} {...enlace(t.ruta)} className="tab" aria-current={ruta === t.ruta ? 'page' : undefined}>
            <Icon path={t.icon} />
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
      <main className="pantalla">
        {sinSenal && <p className="aviso">Sin conexión. Puedes marcar productos; se guardan al volver la señal.</p>}
        {!datos ? (
          sinSenal ? null : <Spinner label="Cargando…" />
        ) : ruta === '/cocinar' ? (
          <Cocinar datos={datos} />
        ) : ruta === '/perfil' ? (
          <Perfil datos={datos} />
        ) : (
          <Despensa productos={datos.productos} />
        )}
      </main>
    </div>
  )
}
