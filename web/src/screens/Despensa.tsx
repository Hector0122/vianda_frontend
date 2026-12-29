import { useState } from 'react'
import { DeleteButton, intentar } from '../components'
import { avisos, GRUPOS } from '../lib'
import { agregarProducto, borrarProducto, cambiarProducto } from '../store'
import type { Grupo, Producto } from '../types'

function Fila({ p, editando }: { p: Producto; editando: boolean }) {
  return (
    <li className="producto">
      <label>
        <input type="checkbox" checked={p.hay} onChange={(e) => void intentar(cambiarProducto(p.id, { hay: e.target.checked }))} />
        {p.nombre}
      </label>
      {editando && (
        <>
          <select className="entrada" value={p.grupo} aria-label={`Grupo de ${p.nombre}`} onChange={(e) => void intentar(cambiarProducto(p.id, { grupo: e.target.value as Grupo }))}>
            {GRUPOS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
          <DeleteButton title={p.nombre} onConfirm={() => void intentar(borrarProducto(p.id))} />
        </>
      )}
    </li>
  )
}

export function Despensa({ productos }: { productos: Producto[] }) {
  const [nombre, setNombre] = useState('')
  const [editando, setEditando] = useState(false)
  const faltan = productos.filter((p) => !p.hay)
  const hay = productos.filter((p) => p.hay)

  return (
    <>
      <header className="encabezado">
        <h1>Despensa</h1>
        <button type="button" className="boton chico" aria-pressed={editando} onClick={() => setEditando(!editando)}>
          {editando ? 'Listo' : 'Editar'}
        </button>
      </header>
      <form
        className="buscador"
        onSubmit={(e) => {
          e.preventDefault()
          // El texto se borra solo si se guardó.
          void intentar(
            agregarProducto(nombre).then(() => setNombre('')),
            `${nombre.trim()} está en el mandado`,
          )
        }}
      >
        <input className="entrada" placeholder="Agregar al mandado…" aria-label="Producto" value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} enterKeyHint="done" />
        <button type="submit" className="boton primario" disabled={!nombre.trim()}>
          Agregar
        </button>
      </form>
      {avisos(productos).map((a) => (
        <p key={a} className="aviso">
          {a}
        </p>
      ))}

      <section className="grupo" aria-label="Por comprar">
        <h2>
          Por comprar <span className="contador">{faltan.length}</span>
        </h2>
        {faltan.length ? (
          <ul className="lista">
            {faltan.map((p) => (
              <Fila key={p.id} p={p} editando={editando} />
            ))}
          </ul>
        ) : (
          <p className="tenue">No falta nada. Desmarca algo cuando se acabe.</p>
        )}
      </section>

      <section className="grupo" aria-label="En casa">
        <h2>
          En casa <span className="contador">{hay.length}</span>
        </h2>
        {GRUPOS.map((g) => {
          const suyos = hay.filter((p) => p.grupo === g.key)
          return suyos.length ? (
            <div key={g.key} className={`g-${g.key}`}>
              <h3>{g.label}</h3>
              <ul className="lista">
                {suyos.map((p) => (
                  <Fila key={p.id} p={p} editando={editando} />
                ))}
              </ul>
            </div>
          ) : null
        })}
      </section>
    </>
  )
}
