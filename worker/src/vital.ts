// Vital (otro Worker de la cuenta) por service binding: "Hice tal receta" le llega solo, y de
// allá vienen los pasos y el ejercicio para la guía del día. Vianda funciona igual sin Vital.
import type { Env } from './env'

export interface Movimiento {
  fecha: string
  /** null: ese día no hay pasos anotados. */
  pasos: number | null
  kcalPasos: number
  kcalEjercicio: number
}

/** Lo que Vianda usa de la clase `Buzon` de vital-cloud. */
export interface Vital {
  dejar(aviso: unknown): Promise<{ ok: boolean; motivo?: string }>
  quitar(app: string, ref: string, antes?: { nota?: string }): Promise<boolean>
  movimiento(desde: string, hasta: string, cuerpo: { peso: number; altura: number }): Promise<Movimiento[]>
}

type Aviso = { quitar?: true; fecha: string; nota: string; titulo: string }

const guardarAviso = (db: D1Database, ref: string, a: Aviso) => db.prepare('INSERT OR REPLACE INTO avisos_vital (ref, datos) VALUES (?, ?)').bind(ref, JSON.stringify(a))

/** Que Vital anote que cocinó. Sin minutos: la receta dice cuánto tarda, no cuánto tardó. */
export const avisarQueCocino = (db: D1Database, ref: string, fecha: string, receta: string) => guardarAviso(db, ref, { fecha, nota: `Hice ${receta}`, titulo: receta })

/** Que lo quite. Si en Vital cambió la nota, allá se queda. */
export const avisarQueNo = (db: D1Database, ref: string, fecha: string, receta: string) => guardarAviso(db, ref, { quitar: true, fecha, nota: `Hice ${receta}`, titulo: receta })

/** Manda lo pendiente. Lo que falle se queda para la próxima vez que abra Vianda. */
export async function mandarAVital(env: Env): Promise<void> {
  if (!env.VITAL) return
  const { results } = await env.DB.prepare('SELECT ref, datos FROM avisos_vital LIMIT 20').all<{ ref: string; datos: string }>()
  for (const { ref, datos } of results) {
    const a = JSON.parse(datos) as Aviso
    try {
      if (a.quitar) await env.VITAL.quitar('vianda', ref, { nota: a.nota })
      else {
        const r = await env.VITAL.dejar({ app: 'vianda', ref, actividad: 'cocinar', fecha: a.fecha, nota: a.nota, titulo: a.titulo })
        if (!r.ok) console.warn('vital no lo quiso:', r.motivo) // reintentar daría lo mismo
      }
      // Con `datos` en el WHERE: si lo borró mientras se mandaba, ese aviso nuevo se queda.
      await env.DB.prepare('DELETE FROM avisos_vital WHERE ref = ? AND datos = ?').bind(ref, datos).run()
    } catch (e) {
      console.error('vital: no contestó', String(e).slice(0, 100))
      return
    }
  }
}
