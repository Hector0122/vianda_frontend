// Piezas que comparten varias pantallas.
import { mdiDeleteOutline } from '@mdi/js'
import { useState } from 'react'
import { Icon } from './Icon'
import { Toast } from './toast'

/** Corre una acción y avisa en un toast si falla. */
export const intentar = (accion: Promise<unknown>, exito?: string) =>
  accion.then(
    () => exito && Toast.show({ text1: exito }),
    (e: Error) => Toast.show({ type: 'error', text1: e.message }),
  )

/** Botón de borrar en dos toques (sin confirm() del navegador). */
export function DeleteButton({ onConfirm, title }: { onConfirm: () => void; title: string }) {
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      className={`boton chico peligro${armed ? ' confirmar' : ''}`}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
      aria-label={armed ? `Confirmar: eliminar ${title}` : `Eliminar ${title}`}
    >
      {armed ? '¿Eliminar?' : <Icon path={mdiDeleteOutline} size={18} />}
    </button>
  )
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="cargando" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}
