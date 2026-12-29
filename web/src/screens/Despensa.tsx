import { useState } from 'react'
import { DeleteButton, intentar } from '../components'
import { avisos, dibujo, GRUPOS } from '../lib'
import { agregarProducto, borrarProducto, cambiarProducto } from '../store'
import { Toast } from '../toast'
import type { Grupo, Producto } from '../types'

const Dibujo = ({ p }: { p: Producto }) => (
  <span className="dibujo" aria-hidden="true">
    {dibujo(p.nombre, p.grupo)}
  </span>
)

function Losa({ p }: { p: Producto }) {
  return (
    <button
      type="button"
      className={`losa g-${p.grupo}`}
      onClick={() => {
        Toast.show({ text1: `${p.nombre} pasó a "Por comprar"` })
        void intentar(cambiarProducto(p.id, { hay: false }))
      }}
    >
      <Dibujo p={p} />
      {p.nombre}
    </button>
  )
}

function Renglon({ p, conGrupo }: { p: Producto; conGrupo?: boolean }) {
  return (
    <li className="producto">
      {conGrupo ? (
        <>
          <Dibujo p={p} />
          <span className="nombre">{p.nombre}</span>
          <select className="entrada" value={p.grupo} aria-label={`Grupo de ${p.nombre}`} onChange={(e) => void intentar(cambiarProducto(p.id, { grupo: e.target.value as Grupo }))}>
            {GRUPOS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
        </>
      ) : (
        <label>
          <input type="checkbox" checked={p.hay} onChange={() => void intentar(cambiarProducto(p.id, { hay: true }))} />
          <Dibujo p={p} />
          <span className="nombre">{p.nombre}</span>
        </label>
      )}
      <DeleteButton title={p.nombre} onConfirm={() => void intentar(borrarProducto(p.id), `${p.nombre} se borró`)} />
    </li>
  )
}

export function Despensa({ productos }: { productos: Producto[] }) {
  const [vista, setVista] = useState<'casa' | 'comprar'>('casa')
  const [nombre, setNombre] = useState('')
  const [editando, setEditando] = useState(false)
  const hay = productos.filter((p) => p.hay)
  const faltan = productos.filter((p) => !p.hay)
  const enCasa = vista === 'casa'

  async function agregar() {
    const nuevo = await agregarProducto(nombre)
    if (enCasa) await cambiarProducto(nuevo.id, { hay: true })
    setNombre('') // el texto se borra solo si se guardó
  }

  return (
    <>
      <header className="encabezado">
        <h1 className="display">Tu despensa</h1>
      </header>
      <div className="segmento" role="group" aria-label="Qué ver">
        <button type="button" aria-pressed={enCasa} onClick={() => setVista('casa')}>
          En casa {hay.length}
        </button>
        <button type="button" aria-pressed={!enCasa} onClick={() => setVista('comprar')}>
          Por comprar {faltan.length}
        </button>
      </div>
      <form
        className="buscador"
        onSubmit={(e) => {
          e.preventDefault()
          void intentar(agregar(), `${nombre.trim()} se agregó`)
        }}
      >
        <input className="entrada" placeholder={enCasa ? 'Agregar algo que tengo…' : 'Agregar al mandado…'} aria-label="Producto" value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} enterKeyHint="done" />
        <button type="submit" className="boton primario" disabled={!nombre.trim()}>
          Agregar
        </button>
      </form>
      {avisos(productos).map(({ texto, ideas }) => (
        <section key={texto} className="tarjeta sugerencia">
          <strong>{texto}</strong>
          {ideas.length ? (
            <div className="chips">
              {ideas.map((i) => (
                <button key={i} type="button" className="chip" aria-label={`Agregar ${i} al mandado`} onClick={() => void intentar(agregarProducto(i), `${i} está en el mandado`)}>
                  {dibujo(i)} + {i}
                </button>
              ))}
            </div>
          ) : (
            <span className="tenue">Ya tienes ideas en "Por comprar".</span>
          )}
        </section>
      ))}

      {enCasa ? (
        <>
          <div className="encabezado">
            <p className="tenue">{editando ? 'Cambia el grupo o borra.' : 'Toca lo que se acabó.'}</p>
            <button type="button" className="boton chico" aria-pressed={editando} onClick={() => setEditando(!editando)}>
              {editando ? 'Listo' : 'Editar o borrar'}
            </button>
          </div>
          {GRUPOS.map((g) => {
            const suyos = hay.filter((p) => p.grupo === g.key)
            if (!suyos.length) return null
            return (
              <section key={g.key} className="grupo" aria-label={g.label}>
                <h2>{g.label}</h2>
                {editando ? (
                  <ul className="lista">
                    {suyos.map((p) => (
                      <Renglon key={p.id} p={p} conGrupo />
                    ))}
                  </ul>
                ) : (
                  <div className="losas">
                    {suyos.map((p) => (
                      <Losa key={p.id} p={p} />
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </>
      ) : (
        <>
          <p className="tenue">{faltan.length ? 'Marca lo que ya compraste, o bórralo si ya no lo quieres.' : 'No falta nada por ahora.'}</p>
          <ul className="lista">
            {faltan.map((p) => (
              <Renglon key={p.id} p={p} />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
