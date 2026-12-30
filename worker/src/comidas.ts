// El diario: lo que se comió y el agua.
import { HttpError } from './env'

/** De dónde salieron las calorías. "etiqueta" y "mano" son números que alguien leyó; lo demás es un estimado. */
export const FUENTES = ['receta', 'tabla', 'etiqueta', 'ia', 'mano'] as const

export interface Comida {
  id: string
  fecha: string
  tipo: 'comida' | 'agua'
  nombre: string
  kcal: number
  ml: number | null
  fuente: (typeof FUENTES)[number]
  /** El nombre de la receta, si la acaba de hacer: eso también se anota en Vital. */
  cocine: string | null
  creadaEn: string
}

const bad = (m: string) => new HttpError(400, m)
const FECHA = /^\d{4}-\d{2}-\d{2}$/
export const esFecha = (v: unknown): v is string => typeof v === 'string' && FECHA.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

export const hoyEn = (ahora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tijuana', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)
export function sumarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const entero = (v: unknown, campo: string, min: number, max: number) => {
  if (typeof v !== 'number' || !(v >= min && v <= max)) throw bad(`${campo} debe estar entre ${min} y ${max}`)
  return Math.round(v)
}

export function leerComida(id: string, b: Record<string, unknown>): Comida {
  if (!esFecha(b.fecha)) throw bad('fecha debe ser AAAA-MM-DD')
  if (b.fecha > sumarDias(hoyEn(), 1)) throw bad('Ese día todavía no llega')
  const creadaEn = typeof b.creadaEn === 'string' && !Number.isNaN(Date.parse(b.creadaEn)) ? new Date(b.creadaEn).toISOString() : new Date().toISOString()
  if (b.tipo === 'agua') return { id, fecha: b.fecha, tipo: 'agua', nombre: 'Agua', kcal: 0, ml: entero(b.ml, 'ml', 1, 3000), fuente: 'mano', cocine: null, creadaEn }
  if (b.tipo !== 'comida') throw bad('tipo debe ser comida o agua')
  const nombre = typeof b.nombre === 'string' ? b.nombre.trim() : ''
  if (!nombre || nombre.length > 120) throw bad('nombre debe ser texto de hasta 120 caracteres')
  if (!FUENTES.includes(b.fuente as Comida['fuente'])) throw bad(`fuente debe ser una de: ${FUENTES.join(', ')}`)
  const cocine = typeof b.cocine === 'string' ? b.cocine.trim().slice(0, 100) || null : null
  return { id, fecha: b.fecha, tipo: 'comida', nombre, kcal: entero(b.kcal, 'kcal', 0, 5000), ml: null, fuente: b.fuente as Comida['fuente'], cocine, creadaEn }
}

export async function comidasEntre(db: D1Database, desde: string, hasta: string): Promise<Comida[]> {
  const { results } = await db
    .prepare('SELECT id, fecha, tipo, nombre, kcal, ml, fuente, cocine, creada_en AS creadaEn FROM comidas WHERE fecha >= ? AND fecha <= ? ORDER BY creada_en')
    .bind(desde, hasta)
    .all<Comida>()
  return results
}

export const guardarComida = (db: D1Database, c: Comida) =>
  db
    .prepare('INSERT OR IGNORE INTO comidas (id, fecha, tipo, nombre, kcal, ml, fuente, cocine, creada_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(c.id, c.fecha, c.tipo, c.nombre, c.kcal, c.ml, c.fuente, c.cocine, c.creadaEn)

export interface DiaComido {
  fecha: string
  kcal: number
  agua: number // ml
  cosas: number // cuántas cosas anotó de comer; con pocas, el día está incompleto
}

/** Un renglón por día con algo anotado: es lo que lee Vital. */
export async function porDia(db: D1Database, desde: string, hasta: string): Promise<DiaComido[]> {
  const { results } = await db
    .prepare(
      `SELECT fecha, SUM(kcal) AS kcal, COALESCE(SUM(CASE WHEN tipo = 'agua' THEN ml END), 0) AS agua, SUM(tipo = 'comida') AS cosas
       FROM comidas WHERE fecha >= ? AND fecha <= ? GROUP BY fecha ORDER BY fecha`,
    )
    .bind(desde, hasta)
    .all<DiaComido>()
  return results
}
