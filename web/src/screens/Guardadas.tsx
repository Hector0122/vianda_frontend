import { DeleteButton, intentar } from '../components'
import { borrarReceta } from '../store'
import type { Todo } from '../types'
import { Tarjeta } from './Cocinar'

export function Guardadas({ datos }: { datos: Todo }) {
  return (
    <>
      <header className="encabezado">
        <h1 className="display">Tus recetas</h1>
      </header>
      {datos.recetas.length === 0 && <p className="tenue">Las recetas que guardes en Cocinar se ven aquí, también sin internet.</p>}
      <div className="recetas">
        {datos.recetas.map((r) => (
          <Tarjeta key={r.id} r={r} productos={datos.productos}>
            <DeleteButton title={r.nombre} onConfirm={() => void intentar(borrarReceta(r.id), 'Receta borrada')} />
          </Tarjeta>
        ))}
      </div>
    </>
  )
}
