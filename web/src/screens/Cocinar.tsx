import { useEffect, useState } from 'react'
import * as api from '../api'
import { intentar, Spinner } from '../components'
import { fechaDe, miles, nueva } from '../diario'
import { dibujo, repartir } from '../lib'
import { agregarProducto, anotar, guardarReceta } from '../store'
import type { Modo, Producto, Receta, Todo } from '../types'

const APARATO = { horno: 'Horno freidora', microondas: 'Microondas', ambos: 'Horno y microondas', ninguno: 'Sin cocinar' }
const MODOS: { key: Modo; label: string; ayuda: string }[] = [
  { key: 'casa', label: 'Con lo que tengo', ayuda: 'Recetas para hacer ya, sin comprar nada.' },
  { key: 'compras', label: 'Ir de compras', ayuda: 'Recetas para salir de lo mismo. Te digo qué comprar.' },
]
const ANTOJOS = [
  { label: '🍓 Dulce', antojo: 'algo dulce' },
  { label: '⚡ Rápido', antojo: 'algo rápido, de 10 minutos o menos' },
  { label: '🍗 Pollo', antojo: 'pollo' },
  { label: '🌮 Mexicano', antojo: 'algo mexicano' },
]

// Las sugerencias sobreviven a cambiar de pestaña y a recargar (la app se actualiza sola).
const IDEAS = 'vianda.ideas.2' // cambia cuando cambia la forma de Receta
let ultimas: { modo: Modo; recetas: Receta[] } = { modo: 'casa', recetas: [] }
try {
  ultimas = JSON.parse(sessionStorage.getItem(IDEAS) ?? 'null') ?? ultimas
} catch {
  /* sin almacenamiento: empieza vacío */
}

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

/** La foto del platillo. Mientras llega, o si no sale, los dibujos. */
function Portada({ r, grupo, dibujos }: { r: Receta; grupo: string; dibujos: string[] }) {
  const platillo = r.foto ?? `${r.nombre}. ${[...r.ingredientes, ...r.faltan].map((i) => i.producto).join(', ')}`.slice(0, 500)
  const [url, setUrl] = useState<string | null>() // undefined: en camino; null: no salió
  useEffect(() => {
    let vigente = true
    api.foto(platillo).then(
      (u) => vigente && setUrl(u),
      () => vigente && setUrl(null),
    )
    return () => void (vigente = false)
  }, [platillo])
  if (url) return <img className="portada foto" src={url} alt="Idea de cómo podría quedar" />
  return (
    <span className={`portada g-${grupo}${url === undefined ? ' en-camino' : ''}`} aria-hidden="true">
      {dibujos.join(' ')}
    </span>
  )
}

const PARTES = [
  { label: '¼', n: 0.25, dicho: 'un cuarto' },
  { label: '½', n: 0.5, dicho: 'la mitad' },
  { label: '¾', n: 0.75, dicho: 'tres cuartos' },
  { label: 'Toda', n: 1, dicho: '' },
]

/** "La hice": cuánto comió de ella. Lo que quedó se anota otro día como "ya estaba hecha". */
function LaHice({ r }: { r: Receta }) {
  const [abierto, setAbierto] = useState(false)
  const [yaEstaba, setYaEstaba] = useState(false)
  if (!abierto)
    return (
      <button type="button" className="boton chico primario" onClick={() => setAbierto(true)}>
        La hice
      </button>
    )
  return (
    <div className="anotando hice">
      <strong>¿Cuánto comiste?</strong>
      <div className="partes">
        {PARTES.map((p) => (
          <button
            key={p.label}
            type="button"
            className="boton"
            aria-label={`${p.dicho || 'toda'}, unas ${miles(r.calorias.total * p.n)} calorías`}
            onClick={() => {
              const nombre = p.dicho ? `${r.nombre} (${p.dicho})` : r.nombre
              void intentar(anotar(nueva(fechaDe(), { nombre, kcal: r.calorias.total * p.n, fuente: 'receta', cocine: yaEstaba ? null : r.nombre })), 'Anotado en Hoy')
              setAbierto(false)
              setYaEstaba(false)
            }}
          >
            {p.label}
            <small>≈ {miles(r.calorias.total * p.n)}</small>
          </button>
        ))}
      </div>
      <label className="ya">
        <input type="checkbox" checked={yaEstaba} onChange={(e) => setYaEstaba(e.target.checked)} /> Ya estaba hecha, comí lo que quedó
      </label>
      <button type="button" className="boton chico" onClick={() => setAbierto(false)}>
        Cancelar
      </button>
    </div>
  )
}

export function Tarjeta({ r, productos, children }: { r: Receta; productos: Producto[]; children: React.ReactNode }) {
  const { tienes, faltan } = repartir(r, productos)
  const porAgregar = faltan.filter((i) => !i.enLista)
  const principales = [...tienes, ...faltan].filter((i) => i.enLista?.grupo !== 'extra')
  const dibujos = [...new Set(principales.map((i) => dibujo(i.producto, i.enLista?.grupo)))].slice(0, 3)
  const porciones = (titulo: string, lista: typeof tienes) =>
    lista.length > 0 && (
      <>
        <h3>{titulo}</h3>
        <ul>
          {lista.map((i) => (
            <li key={i.producto}>
              {i.producto}: {i.cantidad}
            </li>
          ))}
        </ul>
      </>
    )

  return (
    <article className="receta">
      <details>
        <summary>
          <Portada r={r} grupo={tienes.find((i) => i.enLista?.grupo !== 'extra')?.enLista?.grupo ?? 'verdura'} dibujos={dibujos} />
          <strong className="display">{r.nombre}</strong>
          <span className="tenue">
            ≈ {miles(r.calorias.total)} kcal · {r.minutos} min · {APARATO[r.aparato]}
            {faltan.length ? '' : ' · Tienes todo'}
          </span>
          {faltan.length > 0 && (
            <span className="faltan">
              Te falta: {faltan.map((i) => i.producto).join(', ')}
            </span>
          )}
          <span className="abrir" />
        </summary>
        {porciones('Tienes', tienes)}
        {porciones('Te falta', faltan)}
        <h3>Pasos</h3>
        <ol>
          {r.pasos.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ol>
        <h3>Calorías</h3>
        <ul className="desglose">
          {r.calorias.detalle
            .filter((d) => d.kcal > 0)
            .sort((a, b) => b.kcal - a.kcal)
            .map((d) => (
              <li key={d.producto}>
                {d.producto} <span className="contador">≈ {miles(d.kcal)}</span>
              </li>
            ))}
        </ul>
        <p className="tenue">
          Es toda la receta, estimado con tablas del USDA.{r.calorias.sinDato.length > 0 && ` Falta contar: ${r.calorias.sinDato.join(', ')}.`}
        </p>
      </details>
      <div className="acciones">
        <LaHice r={r} />
        {porAgregar.length > 0 && (
          <Accion
            texto="Agregar lo que falta al mandado"
            exito="Ya está en el mandado"
            hacer={async () => {
              for (const i of porAgregar) await agregarProducto(i.producto)
            }}
          />
        )}
        {faltan.length > 0 && !porAgregar.length && <span className="tenue">Ya está en el mandado</span>}
        {children}
      </div>
    </article>
  )
}

export function Cocinar({ datos }: { datos: Todo }) {
  const [modo, setModo] = useState(ultimas.modo)
  const [antojo, setAntojo] = useState('')
  const [recetas, setRecetas] = useState(ultimas.recetas)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  async function pedir(texto: string) {
    setCargando(true)
    setError('')
    try {
      ultimas = { modo, recetas: (await api.cocinar(modo, texto)).recetas }
      setRecetas(ultimas.recetas)
      try {
        sessionStorage.setItem(IDEAS, JSON.stringify(ultimas))
      } catch {
        /* sin almacenamiento: siguen en memoria */
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCargando(false)
    }
  }

  return (
    <>
      <header className="encabezado">
        <h1 className="display">¿Qué se te antoja?</h1>
      </header>
      <div className="segmento" role="group" aria-label="Con qué cocinar">
        {MODOS.map((m) => (
          <button key={m.key} type="button" aria-pressed={modo === m.key} disabled={cargando} onClick={() => setModo(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="tenue">{MODOS.find((m) => m.key === modo)!.ayuda}</p>
      <form
        className="buscador"
        onSubmit={(e) => {
          e.preventDefault()
          void pedir(antojo)
        }}
      >
        <input className="entrada" placeholder="Algo con pollo…" aria-label="Antojo" value={antojo} maxLength={100} onChange={(e) => setAntojo(e.target.value)} />
        <button type="submit" className="boton primario" disabled={cargando}>
          Dame ideas
        </button>
      </form>
      <div className="chips">
        {ANTOJOS.map((a) => (
          <button
            key={a.antojo}
            type="button"
            className="chip"
            disabled={cargando}
            onClick={() => {
              setAntojo(a.antojo)
              void pedir(a.antojo)
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {cargando ? (
        <Spinner label={modo === 'casa' ? 'Viendo qué sale con lo que hay…' : 'Buscando algo que se antoje…'} />
      ) : (
        <div className="recetas">
          {recetas.map((r) => (
            <Tarjeta key={r.nombre} r={r} productos={datos.productos}>
              {datos.recetas.some((g) => g.nombre === r.nombre) ? <span className="tenue">Guardada</span> : <Accion texto="Guardar receta" exito="Receta guardada" hacer={() => guardarReceta(r)} />}
            </Tarjeta>
          ))}
        </div>
      )}
    </>
  )
}
