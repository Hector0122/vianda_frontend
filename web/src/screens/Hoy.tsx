import { mdiChevronLeft, mdiChevronRight } from '@mdi/js'
import { useState } from 'react'
import { DeleteButton, intentar } from '../components'
import { fechaDe, kcal, miles, nombreDia, nueva, resumen, sumarDias } from '../diario'
import { Icon } from '../Icon'
import { dibujo } from '../lib'
import { enlace } from '../router'
import { anotar, borrarComida } from '../store'
import type { Todo } from '../types'
import { Anotar } from './Anotar'

const AGUA = [
  { ml: 250, label: 'Vaso' },
  { ml: 500, label: 'Botella' },
]
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })

export function Hoy({ datos: { comidas, guia, perfil } }: { datos: Todo }) {
  const hoy = fechaDe()
  const [atras, setAtras] = useState(0) // días antes de hoy: así cambia solo a medianoche
  const fecha = sumarDias(hoy, -atras)
  const { comio, aguas, kcal: total, agua } = resumen(comidas, fecha)
  const exacto = comio.length > 0 && comio.every((c) => c.fuente === 'etiqueta' || c.fuente === 'mano')

  return (
    <>
      <header className="encabezado">
        <h1 className="display">{nombreDia(fecha, hoy)}</h1>
        <div className="acciones">
          <button type="button" className="boton chico" aria-label="Día anterior" disabled={atras >= 29} onClick={() => setAtras(atras + 1)}>
            <Icon path={mdiChevronLeft} />
          </button>
          <button type="button" className="boton chico" aria-label="Día siguiente" disabled={!atras} onClick={() => setAtras(atras - 1)}>
            <Icon path={mdiChevronRight} />
          </button>
        </div>
      </header>

      <section className="tarjeta dia" aria-label="Calorías del día">
        <p>
          <strong className="display">
            {exacto || !comio.length ? '' : '≈ '}
            {miles(total)}
          </strong>{' '}
          kcal
        </p>
        {guia ? (
          <>
            <div className="barra" role="img" aria-label={`${miles(total)} de unas ${miles(guia.kcal)} calorías`}>
              <span style={{ width: `${Math.min(100, (total / guia.kcal) * 100)}%` }} />
            </div>
            <p className="tenue">
              Tu guía: unas {miles(guia.kcal)} al día, según {guia.base === 'vital' ? 'tus pasos y ejercicio de la última semana en Vital' : 'la actividad que pusiste en Mi plato'}.
            </p>
          </>
        ) : (
          !perfil && (
            <p className="tenue">
              Pon tus datos en <a {...enlace('/perfil')}>Mi plato</a> y aquí sale una guía de cuánto comer al día.
            </p>
          )
        )}
      </section>

      <section className="tarjeta agua" aria-label="Agua">
        <p>
          <span aria-hidden="true">💧</span> <strong className="display">{miles(agua)}</strong> ml de agua
        </p>
        <div className="acciones">
          {AGUA.map((a) => (
            <button key={a.ml} type="button" className="boton" aria-label={`Anotar ${a.label.toLowerCase()} de ${a.ml} mililitros`} onClick={() => void intentar(anotar(nueva(fecha, { nombre: 'Agua', kcal: 0, fuente: 'mano', tipo: 'agua', ml: a.ml })))}>
              + {a.label} <small>{a.ml}</small>
            </button>
          ))}
          {aguas.length > 0 && (
            <button type="button" className="boton chico" onClick={() => void intentar(borrarComida(aguas.at(-1)!.id))}>
              Quitar última
            </button>
          )}
        </div>
      </section>

      <Anotar key={fecha} fecha={fecha} comidas={comidas} />

      {comio.length > 0 ? (
        <ul className="lista" aria-label="Lo que comiste">
          {comio.map((c) => (
            <li key={c.id} className="comida">
              <span className="dibujo" aria-hidden="true">
                {c.fuente === 'receta' ? '🍳' : dibujo(c.nombre.split(',')[0], 'ocasional')}
              </span>
              <span className="nombre">
                {c.nombre}
                <span className="tenue">
                  {fechaDe(new Date(c.creadaEn)) === c.fecha ? `${hora(c.creadaEn)} · ` : ''}
                  {kcal(c)}
                </span>
              </span>
              <DeleteButton title={c.nombre} onConfirm={() => void intentar(borrarComida(c.id), 'Se borró')} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="tenue">Todavía no hay comida anotada. Las recetas se anotan con "La hice", en su tarjeta.</p>
      )}
    </>
  )
}
