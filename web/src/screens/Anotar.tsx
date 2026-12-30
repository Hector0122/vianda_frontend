// Anotar algo que se comió o se tomó: por nombre, por código o escribiendo las calorías.
import { mdiBarcodeScan, mdiClose, mdiMinus, mdiPlus } from '@mdi/js'
import { useState } from 'react'
import { alimento, parecidos, sugerir, type Alimento } from '../../../worker/src/alimentos'
import * as api from '../api'
import { ApiError } from '../api'
import { intentar, Spinner } from '../components'
import { cantidad, esPeso, frecuentes, kcal, miles, nueva, opcionesDe, opcionesDeMarca, type Opcion } from '../diario'
import { Icon } from '../Icon'
import { dibujo } from '../lib'
import { anotar } from '../store'
import type { Comida, Estimado, Marca } from '../types'
import { Escaner } from './Escaner'

type Paso =
  | { en: 'buscar' }
  | { en: 'camara' }
  | { en: 'esperar'; que: string }
  | { en: 'medir'; nombre: string; opciones: Opcion[]; fuente: Comida['fuente']; deOFF?: boolean; corregir?: Marca }
  | { en: 'sinCalorias'; producto: Marca }
  | { en: 'marcas'; lista: Marca[] }
  | { en: 'estimado'; de: Estimado }
  | { en: 'mano'; nombre: string; codigo?: string; aviso?: string; producto?: Marca }

const Quitar = ({ onClick, texto }: { onClick: () => void; texto: string }) => (
  <button type="button" className="boton chico" onClick={onClick}>
    {texto}
  </button>
)
const Credito = () => <p className="pista">Datos de Open Food Facts, que llena la gente: compáralos con la etiqueta.</p>

export function Anotar({ fecha, comidas }: { fecha: string; comidas: Comida[] }) {
  const [paso, setPaso] = useState<Paso>({ en: 'buscar' })
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const limpio = texto.trim()
  const conocidos = sugerir(limpio)
  const repetidos = frecuentes(comidas, 30).filter((c) => !limpio || c.nombre.toLowerCase().includes(limpio.toLowerCase())).slice(0, limpio ? 3 : 5)

  const volver = () => {
    setPaso({ en: 'buscar' })
    setError('')
  }
  function listo(...nuevas: Comida[]) {
    void intentar(anotar(...nuevas), `Anotado: ${kcal({ kcal: nuevas.reduce((n, c) => n + c.kcal, 0), fuente: nuevas[0].fuente })}`)
    setTexto('')
    volver()
  }
  /** Pide algo al Worker; si falla, vuelve y lo dice. */
  async function pedir(que: string, hacer: () => Promise<Paso>) {
    setError('')
    setPaso({ en: 'esperar', que })
    try {
      setPaso(await hacer())
    } catch (e) {
      setPaso({ en: 'buscar' })
      setError((e as Error).message)
    }
  }
  const medir = (m: Marca): Paso => {
    const nombre = m.marca && !m.nombre.toLowerCase().includes(m.marca.toLowerCase()) ? `${m.nombre} (${m.marca})` : m.nombre
    const parecido = m.alimento && alimento(m.alimento)
    const corregir = m.propia && m // lo que escribió la persona puede traer un error
    if (parecido) return { en: 'medir', nombre, opciones: opcionesDe(parecido), fuente: 'tabla', corregir }
    if (m.kcal100 === null && m.kcalUna === null) return { en: 'sinCalorias', producto: { ...m, nombre } }
    return { en: 'medir', nombre, opciones: opcionesDeMarca(m), fuente: 'etiqueta', deOFF: !m.propia, corregir }
  }
  const conCodigo = (codigo: string) =>
    pedir('Buscando el producto…', async () => {
      try {
        return medir(await api.producto(codigo))
      } catch (e) {
        // Solo se da de alta el que no existe; si nada más falló la búsqueda, no.
        if (e instanceof ApiError && e.status !== 401) return { en: 'mano', nombre: '', codigo: e.status === 404 ? codigo : undefined, aviso: e.message }
        throw e
      }
    })

  if (paso.en === 'camara') return <Escaner onCodigo={(c) => void conCodigo(c)} onCerrar={volver} />
  if (paso.en === 'esperar') return <Spinner label={paso.que} />
  if (paso.en === 'medir') return <Medir {...paso} onListo={(c) => listo(nueva(fecha, { ...c, fuente: paso.fuente }))} onCorregir={paso.corregir && (() => setPaso({ en: 'mano', nombre: paso.corregir!.nombre, codigo: paso.corregir!.codigo, producto: paso.corregir }))} onCerrar={volver} />
  if (paso.en === 'estimado') return <Revisar de={paso.de} onListo={(cosas) => listo(...cosas.map((c) => nueva(fecha, { ...c, fuente: 'ia' })))} onCerrar={volver} />
  if (paso.en === 'mano')
    return (
      <AMano
        {...paso}
        onCerrar={volver}
        onEtiqueta={(nombre, e) => {
          // Si no se pudo guardar, lo de hoy se anota igual.
          void intentar(api.guardarProducto(paso.codigo!, nombre, e))
          setPaso(medir({ codigo: paso.codigo!, nombre, marca: null, kcalUna: null, porcion: null, propia: true, ...e }))
        }}
        onListo={(nombre, n) => {
          // Un código nuevo se recuerda para la próxima; si eso falla, lo comido se anota igual.
          if (paso.codigo) void intentar(api.guardarProducto(paso.codigo, nombre, { kcal: n }))
          listo(nueva(fecha, { nombre, kcal: n, fuente: 'mano' }))
        }}
      />
    )
  if (paso.en === 'sinCalorias') {
    const { codigo, nombre } = paso.producto
    const como = parecidos(nombre)
    return (
      <section className="tarjeta anotando">
        <h2>{nombre}</h2>
        <p className="tenue">Open Food Facts lo conoce, pero nadie le ha puesto sus calorías.{como.length > 0 && ' ¿Se parece a esto?'}</p>
        <ul className="lista">
          {como.map((x) => (
            <Conocido
              key={x.id}
              x={x}
              onElegir={() => {
                void intentar(api.guardarProducto(codigo, nombre, { alimento: x.id })) // la próxima vez ya lo sabe
                setPaso({ en: 'medir', nombre, opciones: opcionesDe(x), fuente: 'tabla' })
              }}
            />
          ))}
        </ul>
        <div className="acciones">
          <Quitar onClick={() => setPaso({ en: 'mano', nombre, codigo, producto: paso.producto })} texto="Escribir lo de la etiqueta" />
          <Quitar onClick={volver} texto="Cancelar" />
        </div>
      </section>
    )
  }
  if (paso.en === 'marcas')
    return (
      <section className="tarjeta anotando">
        <h2>{paso.lista.length ? '¿Cuál es?' : 'No encontré ninguno'}</h2>
        <ul className="lista">
          {paso.lista.map((m) => (
            <li key={m.codigo}>
              <button type="button" className="opcion" onClick={() => setPaso(medir(m))}>
                <span className="nombre">
                  {m.nombre}
                  {m.marca && <span className="tenue"> {m.marca}</span>}
                </span>
                <span className="tenue">
                  {miles(m.kcal100!)} kcal por 100 {m.unidad}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Credito />
        <div className="acciones">
          <Quitar onClick={volver} texto="Volver" />
          <Quitar onClick={() => setPaso({ en: 'mano', nombre: limpio })} texto="Escribir las calorías" />
        </div>
      </section>
    )

  return (
    <section className="tarjeta anotar" aria-label="Anotar comida o bebida">
      <div className="buscador">
        <input className="entrada" placeholder="¿Qué comiste o tomaste?" aria-label="Qué comiste o tomaste" value={texto} maxLength={200} onChange={(e) => setTexto(e.target.value)} />
        <button type="button" className="boton" aria-label="Leer un código de barras" onClick={() => setPaso({ en: 'camara' })}>
          <Icon path={mdiBarcodeScan} />
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {repetidos.length > 0 && (
        <div className="chips" aria-label="Lo que más anotas">
          {repetidos.map((c) => (
            <button key={c.nombre} type="button" className="chip" onClick={() => listo(nueva(fecha, c))}>
              + {c.nombre} · {miles(c.kcal)}
            </button>
          ))}
        </div>
      )}
      {limpio.length > 1 && (
        <>
          {conocidos.length > 0 && (
            <ul className="lista">
              {conocidos.map((x) => (
                <Conocido key={x.id} x={x} onElegir={() => setPaso({ en: 'medir', nombre: x.nombre, opciones: opcionesDe(x), fuente: 'tabla' })} />
              ))}
            </ul>
          )}
          <div className="acciones varias">
            <button
              type="button"
              className="boton chico"
              onClick={() =>
                void pedir('Calculando…', async () => {
                  const de = await api.estimar(limpio)
                  return de.cosas.length ? { en: 'estimado', de } : { en: 'mano', nombre: limpio, aviso: 'No lo reconocí. Si sabes sus calorías, escríbelas.' }
                })
              }
            >
              Calcular lo que escribí
            </button>
            <button type="button" className="boton chico" onClick={() => void pedir('Buscando marcas…', async () => ({ en: 'marcas', lista: (await api.marcas(limpio.slice(0, 60))).productos }))}>
              Buscar una marca
            </button>
            <button type="button" className="boton chico" onClick={() => setPaso({ en: 'mano', nombre: limpio })}>
              Escribir las calorías
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Conocido({ x, onElegir }: { x: Alimento; onElegir: () => void }) {
  const [o] = opcionesDe(x)
  return (
    <li>
      <button type="button" className="opcion" onClick={onElegir}>
        <span className="dibujo" aria-hidden="true">
          {dibujo(x.nombre, x.bebida ? 'extra' : 'ocasional')}
        </span>
        <span className="nombre">{x.nombre}</span>
        <span className="tenue">
          ≈ {miles(o.kcal)} por {o.medida}
        </span>
      </button>
    </li>
  )
}

function Medir({ nombre, opciones, deOFF, fuente, onListo, onCorregir, onCerrar }: { nombre: string; opciones: Opcion[]; deOFF?: boolean; fuente: Comida['fuente']; onListo: (c: { nombre: string; kcal: number }) => void; onCorregir?: () => void; onCerrar: () => void }) {
  const [cual, setCual] = useState(0)
  const [n, setN] = useState(esPeso(opciones[0]) ? 100 : 1)
  const o = opciones[cual]
  const paso = esPeso(o) ? 10 : 0.5
  const max = esPeso(o) ? 3000 : 20
  const total = o.kcal * n
  const vale = n > 0 && n <= max && total <= 5000
  return (
    <section className="tarjeta anotando">
      <h2>{nombre}</h2>
      {opciones.length > 1 && (
        <div className="chips" role="group" aria-label="Cómo lo mides">
          {opciones.map((op, i) => (
            <button
              key={op.medida}
              type="button"
              className="chip"
              aria-pressed={i === cual}
              onClick={() => {
                setCual(i)
                setN(esPeso(op) ? 100 : 1)
              }}
            >
              {op.medida === 'g' ? 'gramos' : op.medida === 'ml' ? 'mililitros' : op.medida}
              {op.detalle && <small> {op.detalle}</small>}
            </button>
          ))}
        </div>
      )}
      <div className="cuantas">
        <button type="button" className="boton" aria-label="Menos" disabled={n <= paso} onClick={() => setN(Math.max(paso, n - paso))}>
          <Icon path={mdiMinus} />
        </button>
        <input className="entrada" type="number" inputMode="decimal" min={0} max={max} step="any" aria-label={`Cuántas: ${o.medida}`} value={n || ''} onChange={(e) => setN(Number(e.target.value))} />
        <button type="button" className="boton" aria-label="Más" disabled={n + paso > max} onClick={() => setN(n + paso)}>
          <Icon path={mdiPlus} />
        </button>
        <strong className="display">{kcal({ kcal: total, fuente })}</strong>
      </div>
      {deOFF && <Credito />}
      <div className="acciones">
        <button type="button" className="boton primario" disabled={!vale} onClick={() => onListo({ nombre: `${nombre}, ${cantidad(n, o.medida)}`, kcal: total })}>
          Anotar
        </button>
        <button type="button" className="boton" onClick={onCerrar}>
          Cancelar
        </button>
      </div>
      {onCorregir && <Quitar onClick={onCorregir} texto="Corregir sus datos" />}
    </section>
  )
}

function Revisar({ de, onListo, onCerrar }: { de: Estimado; onListo: (cosas: Estimado['cosas']) => void; onCerrar: () => void }) {
  const [cosas, setCosas] = useState(de.cosas)
  return (
    <section className="tarjeta anotando">
      <h2>¿Es esto?</h2>
      <p className="tenue">Los tamaños son supuestos. Quita lo que no vaya.</p>
      <ul className="lista">
        {cosas.map((c, i) => (
          <li key={i} className="comida">
            <span className="nombre">
              {c.nombre}
              <span className="tenue">
                {' '}
                {c.gramos} {c.bebida ? 'ml' : 'g'}
              </span>
            </span>
            <span className="contador">≈ {miles(c.kcal)}</span>
            <button type="button" className="boton chico" aria-label={`Quitar ${c.nombre}`} onClick={() => setCosas(cosas.filter((x) => x !== c))}>
              <Icon path={mdiClose} size={18} />
            </button>
          </li>
        ))}
      </ul>
      {de.sinDato.length > 0 && <p className="tenue">Falta contar: {de.sinDato.join(', ')}.</p>}
      <div className="acciones">
        <button type="button" className="boton primario" disabled={!cosas.length} onClick={() => onListo(cosas)}>
          Anotar ≈ {miles(cosas.reduce((n, c) => n + c.kcal, 0))} kcal
        </button>
        <button type="button" className="boton" onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </section>
  )
}

type Etiqueta = { kcal100: number; unidad: 'g' | 'ml'; envase: number | null }

/** Con código, lo de la etiqueta por 100 g o ml: así la próxima vez se anota otra cantidad. O solo el total. */
function AMano({ nombre, codigo, aviso, producto, onEtiqueta, onListo, onCerrar }: { nombre: string; codigo?: string; aviso?: string; producto?: Marca; onEtiqueta: (nombre: string, e: Etiqueta) => void; onListo: (nombre: string, kcal: number) => void; onCerrar: () => void }) {
  const [etiqueta, setEtiqueta] = useState(!!codigo)
  const [unidad, setUnidad] = useState(producto?.unidad ?? 'g')
  return (
    <form
      className="tarjeta anotando"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const n = String(f.get('nombre')).trim()
        if (!n) return
        if (etiqueta) onEtiqueta(n, { kcal100: Number(f.get('kcal100')), unidad, envase: Number(f.get('envase')) || null })
        else onListo(n, Number(f.get('kcal')))
      }}
    >
      <h2>{producto ? 'Completar el producto' : codigo ? 'Producto nuevo' : 'Escribir las calorías'}</h2>
      {aviso && <p className="tenue">{aviso}</p>}
      {codigo && (
        <div className="chips" role="group" aria-label="Qué vas a escribir">
          <button type="button" className="chip" aria-pressed={etiqueta} onClick={() => setEtiqueta(true)}>
            Lo de la etiqueta
          </button>
          <button type="button" className="chip" aria-pressed={!etiqueta} onClick={() => setEtiqueta(false)}>
            Solo el total
          </button>
        </div>
      )}
      <label className="campo">
        Qué fue
        <input className="entrada" name="nombre" required maxLength={100} defaultValue={nombre.slice(0, 100)} />
      </label>
      {etiqueta ? (
        <>
          <div className="campo">
            <label htmlFor="kcal100">Calorías (kcal) por cada 100</label>
            <div className="buscador">
              <input className="entrada" id="kcal100" name="kcal100" type="number" inputMode="decimal" required min={0} max={902} step="any" defaultValue={producto?.kcal100 ?? undefined} />
              <select className="entrada unidad" aria-label="Gramos o mililitros" value={unidad} onChange={(e) => setUnidad(e.target.value as 'g' | 'ml')}>
                <option value="g">g</option>
                <option value="ml">ml</option>
              </select>
            </div>
          </div>
          <label className="campo">
            Cuánto trae el envase, en {unidad} (si quieres)
            <input className="entrada" name="envase" type="number" inputMode="decimal" min={1} max={5000} step="any" defaultValue={producto?.envase ?? undefined} />
          </label>
        </>
      ) : (
        <label className="campo">
          Calorías de lo que comiste
          <input className="entrada" name="kcal" type="number" inputMode="numeric" required min={0} max={5000} step={1} />
        </label>
      )}
      <div className="acciones">
        <button type="submit" className="boton primario">
          {etiqueta ? 'Seguir' : 'Anotar'}
        </button>
        <button type="button" className="boton" onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
