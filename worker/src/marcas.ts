// Productos con etiqueta: Open Food Facts (openfoodfacts.org, datos abiertos bajo ODbL).
// Se les manda el código o lo que se busca, nada de la persona. Permiten 15 lecturas y 10
// búsquedas por minuto: por eso se busca al tocar el botón, no al escribir, y lo visto se guarda.
import { alimento } from './alimentos'
import { HttpError, type Env } from './env'

export interface Marca {
  codigo: string
  nombre: string
  marca: string | null
  /** kcal por 100 g o ml. null si no se saben, o si es `kcalUna` o `alimento` quien las trae. */
  kcal100: number | null
  /** kcal de uno completo, de los que dio de alta la persona. */
  kcalUna: number | null
  /** Un producto sin calorías: la persona dijo a qué alimento de la tabla se parece. */
  alimento?: string
  /** La dio de alta o la completó la persona: no es de Open Food Facts. */
  propia?: true
  unidad: 'g' | 'ml'
  /** Una porción y el envase completo, en g o ml. */
  porcion: number | null
  envase: number | null
}

const AGENTE = { 'user-agent': 'Vianda/1.0', accept: 'application/json' }
const CAMPOS = 'code,product_name,product_name_es,brands,quantity,product_quantity,product_quantity_unit,serving_quantity,serving_quantity_unit,nutriments'
const DIAS_FRESCO = 60

const n = (v: unknown) => {
  const x = typeof v === 'string' ? Number(v) : v
  return typeof x === 'number' && Number.isFinite(x) ? x : null
}
const peso = (v: unknown) => {
  const x = n(v)
  return x && x > 0 && x <= 5000 ? x : null
}
const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null)

/** null si no trae nombre. Muchos vienen sin calorías, o con unas imposibles (cualquiera puede escribir ahí): van con `kcal100` null. */
export function leerMarca(p: Record<string, unknown>): Marca | null {
  const nombre = texto(p.product_name_es) ?? texto(p.product_name)
  const nut = (p.nutriments ?? {}) as Record<string, unknown>
  const kj = n(nut['energy_100g'])
  const leidas = n(nut['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184)
  const kcal = leidas !== null && leidas >= 0 && leidas <= 902 ? leidas : null
  if (!nombre) return null
  const marca = Array.isArray(p.brands) ? p.brands[0] : typeof p.brands === 'string' ? p.brands.split(',')[0] : null
  const unidad = p.product_quantity_unit === 'ml' || p.serving_quantity_unit === 'ml' || /\d\s*(ml|l|lt)\b/i.test(String(p.quantity ?? '')) ? 'ml' : 'g'
  return {
    codigo: String(p.code ?? ''),
    nombre,
    marca: texto(typeof marca === 'string' ? /^\w\w:/.test(marca) ? marca.slice(3).replace(/-/g, ' ') : marca : null),
    kcal100: kcal === null ? null : Math.round(kcal * 10) / 10,
    kcalUna: null,
    unidad,
    porcion: peso(p.serving_quantity),
    envase: peso(p.product_quantity),
  }
}

/**
 * Un producto que completa la persona, de una de tres formas: lo que dice la etiqueta por 100 g o
 * ml (`kcal100`), a qué alimento de la tabla se parece (`alimento`) o las calorías de uno (`kcal`).
 */
export function leerPropia(codigo: string, b: Record<string, unknown>): Marca {
  const bad = (m: string) => new HttpError(400, m)
  const entre = (campo: string, max: number) => {
    const v = b[campo]
    if (typeof v !== 'number' || !(v >= 0 && v <= max)) throw bad(`${campo} debe estar entre 0 y ${max}`)
    return v
  }
  const nombre = typeof b.nombre === 'string' ? b.nombre.trim() : ''
  if (!nombre || nombre.length > 100) throw bad('nombre debe ser texto de hasta 100 caracteres')
  const base: Marca = { codigo, nombre, marca: null, kcal100: null, kcalUna: null, unidad: 'g', porcion: null, envase: null, propia: true }
  if (b.kcal100 !== undefined) {
    if (b.unidad !== 'g' && b.unidad !== 'ml') throw bad('unidad debe ser g o ml')
    if (b.envase != null && !peso(b.envase)) throw bad('envase debe estar entre 1 y 5000')
    return { ...base, kcal100: Math.round(entre('kcal100', 902) * 10) / 10, unidad: b.unidad, envase: peso(b.envase) }
  }
  if (b.alimento !== undefined) {
    const x = typeof b.alimento === 'string' ? alimento(b.alimento) : undefined
    if (!x) throw bad('alimento no está en la tabla')
    return { ...base, alimento: x.id }
  }
  return { ...base, kcalUna: Math.round(entre('kcal', 5000)) }
}

async function pedir(url: string): Promise<Record<string, unknown> | null> {
  let res: Response
  try {
    res = await fetch(url, { headers: AGENTE, signal: AbortSignal.timeout(8000) })
  } catch (e) {
    console.error('open food facts: no contestó', String(e).slice(0, 100))
    throw new HttpError(502, 'Open Food Facts no contestó. Escríbelo a mano o intenta luego.')
  }
  if (res.status === 404) return null
  if (res.status === 429) throw new HttpError(429, 'Muchas búsquedas seguidas. Espera un minuto.')
  if (!res.ok) throw new HttpError(502, 'Open Food Facts no contestó. Escríbelo a mano o intenta luego.')
  return (await res.json().catch(() => null)) as Record<string, unknown> | null
}

/** El producto de ese código; null si nadie lo tiene. */
export async function porCodigo(env: Env, codigo: string): Promise<Marca | null> {
  const fila = await env.DB.prepare('SELECT datos, propio, visto_en FROM codigos WHERE codigo = ?').bind(codigo).first<{ datos: string; propio: number; visto_en: string }>()
  const guardado = fila && (JSON.parse(fila.datos) as Marca)
  if (fila && (fila.propio || Date.now() - Date.parse(fila.visto_en) < DIAS_FRESCO * 864e5)) return guardado
  let r: Record<string, unknown> | null
  try {
    r = await pedir(`https://world.openfoodfacts.org/api/v2/product/${codigo}?fields=${CAMPOS}`)
  } catch (e) {
    if (guardado) return guardado // mejor lo de hace meses que nada
    throw e
  }
  const marca = r?.status === 1 && r.product ? leerMarca({ ...(r.product as object), code: codigo }) : null
  // Sin calorías no se guarda: quizá mañana alguien ya las puso.
  if (marca && marca.kcal100 !== null) await guardarMarca(env.DB, marca, false)
  return marca
}

export async function guardarMarca(db: D1Database, m: Marca, propio: boolean) {
  await db
    .prepare('INSERT INTO codigos (codigo, datos, propio, visto_en) VALUES (?, ?, ?, ?) ON CONFLICT (codigo) DO UPDATE SET datos = excluded.datos, propio = excluded.propio, visto_en = excluded.visto_en')
    .bind(m.codigo, JSON.stringify(m), Number(propio), new Date().toISOString())
    .run()
}

export async function buscarMarcas(q: string): Promise<Marca[]> {
  const r = await pedir(`https://search.openfoodfacts.org/search?langs=es&page_size=20&fields=${CAMPOS}&q=${encodeURIComponent(q)}`)
  const hits = Array.isArray(r?.hits) ? (r.hits as Record<string, unknown>[]) : []
  return hits.map(leerMarca).filter((m): m is Marca => !!m && m.kcal100 !== null).slice(0, 8)
}
