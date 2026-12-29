import { useState } from 'react'
import * as api from '../api'
import { DeleteButton, intentar, Spinner } from '../components'
import { agregarProducto, borrarReceta, guardarReceta } from '../store'
import type { Receta, Todo } from '../types'

const APARATO = { horno: 'Horno freidora', microondas: 'Microondas', ambos: 'Horno y microondas', ninguno: 'Sin cocinar' }

// Las sugerencias sobreviven a cambiar de pestaña.
let ultimas: Receta[] = []

/** Botón que no se puede tocar dos veces mientras trabaja. */
function Accion({ texto, exito, hacer }: { texto: string; exito: string; hacer: () => Promise<unknown> }) {
  const [ocupado, setOcupado] = useState(false)
  return (
    <button
      type="button"
      className="boton chico"
      disabled={ocupado}
      onClick={() => {
        setOcupado(true)
        void intentar(hacer(), exito).finally(() => setOcupado(false))
      }}
    >
      {texto}
    </button>
  )
}

function Tarjeta({ r, abierta, children }: { r: Receta; abierta?: boolean; children: React.ReactNode }) {
  return (
    <details className="tarjeta receta" open={abierta}>
      <summary>
        <strong>{r.nombre}</strong>
        <span className="tenue">
          {r.minutos} min · {APARATO[r.aparato]}
        </span>
      </summary>
      {r.comprar && <p className="aviso">Compra: {r.comprar}</p>}
      <ul>
        {r.ingredientes.map((i) => (
          <li key={i.producto}>
            {i.producto}: {i.cantidad}
          </li>
        ))}
      </ul>
      <ol>
        {r.pasos.map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ol>
      <div className="acciones">{children}</div>
    </details>
  )
}

export function Cocinar({ datos }: { datos: Todo }) {
  const [antojo, setAntojo] = useState('')
  const [recetas, setRecetas] = useState(ultimas)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  return (
    <>
      <header className="encabezado">
        <h1>¿Qué cocino?</h1>
      </header>
      <form
        className="buscador"
        onSubmit={async (e) => {
          e.preventDefault()
          setCargando(true)
          setError('')
          try {
            ultimas = (await api.cocinar(antojo)).recetas
            setRecetas(ultimas)
          } catch (err) {
            setError((err as Error).message)
          } finally {
            setCargando(false)
          }
        }}
      >
        <input className="entrada" placeholder="¿Algún antojo? (opcional)" aria-label="Antojo" value={antojo} maxLength={100} onChange={(e) => setAntojo(e.target.value)} />
        <button type="submit" className="boton primario" disabled={cargando}>
          Dame ideas
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {cargando ? (
        <Spinner label="Viendo qué sale con lo que hay…" />
      ) : (
        recetas.map((r) => (
          <Tarjeta key={r.nombre} r={r} abierta>
            {datos.recetas.some((g) => g.nombre === r.nombre) ? (
              <span className="tenue">Guardada</span>
            ) : (
              <Accion texto="Guardar receta" exito="Receta guardada" hacer={() => guardarReceta(r)} />
            )}
            {r.comprar && <Accion texto="Agregar al mandado" exito={`${r.comprar} está en el mandado`} hacer={() => agregarProducto(r.comprar!)} />}
          </Tarjeta>
        ))
      )}

      <section className="grupo" aria-label="Guardadas">
        <h2>
          Guardadas <span className="contador">{datos.recetas.length}</span>
        </h2>
        {datos.recetas.length === 0 && <p className="tenue">Las recetas que guardes se ven aquí, también sin internet.</p>}
        {datos.recetas.map((r) => (
          <Tarjeta key={r.id} r={r}>
            <DeleteButton title={r.nombre} onConfirm={() => void intentar(borrarReceta(r.id))} />
          </Tarjeta>
        ))}
      </section>
    </>
  )
}
