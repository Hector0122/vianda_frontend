// Cuentas del diario, sin pantalla ni red.
import { gramosDe, MEDIDAS, type Alimento, type Medida } from '../../worker/src/alimentos'
import type { Comida, Marca } from './types'

export const fechaDe = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function sumarDias(fecha: string, n: number) {
  const [a, m, d] = fecha.split('-').map(Number)
  return fechaDe(new Date(a, m - 1, d + n))
}
export function nombreDia(fecha: string, hoy = fechaDe()) {
  if (fecha === hoy) return 'Hoy'
  if (fecha === sumarDias(hoy, -1)) return 'Ayer'
  const [a, m, d] = fecha.split('-').map(Number)
  const s = new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' })
  return s[0].toUpperCase() + s.slice(1)
}

export const miles = (n: number) => Math.round(n).toLocaleString('es-MX')
/** "≈" cuando es un estimado; lo leído de una etiqueta va sin él. */
export const kcal = (c: Pick<Comida, 'kcal' | 'fuente'>) => `${c.fuente === 'etiqueta' || c.fuente === 'mano' ? '' : '≈ '}${miles(c.kcal)} kcal`

/** Una forma de medir algo y cuánto suma cada una. */
export interface Opcion {
  /** "lata", "taza"… o "g" y "ml", que se escriben a mano. */
  medida: string
  /** Lo que pesa una, para que se vea: "355 ml". */
  detalle?: string
  kcal: number
}
export const esPeso = (o: Opcion) => o.medida === 'g' || o.medida === 'ml'

const ORDEN: Medida[] = ['pieza', 'lata', 'palma', 'vaso', 'rebanada', 'taza', 'bolsa', 'cucharada', ...MEDIDAS]

export function opcionesDe(x: Alimento): Opcion[] {
  const u = x.bebida ? 'ml' : 'g'
  const orden = [...new Set(x.carne ? (['palma', ...ORDEN] as Medida[]) : ORDEN)]
  // Las cucharadas que solo se calculan (de la taza) no se ofrecen, salvo que sea lo suyo.
  const medidas = orden.filter((m) => x.g[m] !== undefined || (m === 'cucharada' && !x.carne && !x.bebida && x.g.taza !== undefined))
  return [
    ...medidas.map((m) => {
      const g = gramosDe(x, m)!
      return { medida: m, detalle: `${miles(g)} ${u}`, kcal: (x.kcal * g) / 100 }
    }),
    { medida: u, kcal: x.kcal / 100 },
  ]
}

export function opcionesDeMarca(m: Marca): Opcion[] {
  if (m.kcal100 === null) return [{ medida: 'pieza', kcal: m.kcalUna ?? 0 }]
  const por = (g: number) => (m.kcal100! * g) / 100
  const una = (medida: string, g: number | null) => (g ? [{ medida, detalle: `${miles(g)} ${m.unidad}`, kcal: por(g) }] : [])
  return [
    // Si la porción es el envase, sobra decirlo dos veces.
    ...(m.porcion === m.envase ? [] : una('porción', m.porcion)),
    ...una('envase', m.envase),
    // Una salsa o un aderezo no se comen por envase.
    ...(m.unidad === 'ml' ? una('cucharada', 15) : []),
    { medida: m.unidad, kcal: por(1) },
  ]
}

const FRACCION: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' }
/** 0.5 lata → "½ lata"; 1.5 taza → "1½ tazas"; 200 ml → "200 ml". */
export function cantidad(n: number, medida: string) {
  if (medida === 'g' || medida === 'ml') return `${miles(n)} ${medida}`
  const entero = Math.floor(n)
  const resto = FRACCION[String(n - entero)]
  const numero = resto ? `${entero || ''}${resto}` : String(Math.round(n * 100) / 100)
  return `${numero} ${n > 1 ? (medida.endsWith('ón') ? `${medida.slice(0, -2)}ones` : `${medida}s`) : medida}`
}

export function resumen(comidas: Comida[], fecha: string) {
  const delDia = comidas.filter((c) => c.fecha === fecha).sort((a, b) => a.creadaEn.localeCompare(b.creadaEn))
  const comio = delDia.filter((c) => c.tipo === 'comida')
  const aguas = delDia.filter((c) => c.tipo === 'agua')
  return { comio, aguas, kcal: comio.reduce((n, c) => n + c.kcal, 0), agua: aguas.reduce((n, c) => n + (c.ml ?? 0), 0) }
}

/** Lo que más se repite, para anotarlo de un toque. Las recetas no: esas se anotan desde su tarjeta. */
export function frecuentes(comidas: Comida[], max = 5): Comida[] {
  const veces = new Map<string, { c: Comida; n: number }>()
  for (const c of comidas) {
    if (c.tipo !== 'comida' || c.fuente === 'receta') continue
    veces.set(c.nombre, { c, n: (veces.get(c.nombre)?.n ?? 0) + 1 })
  }
  return [...veces.values()].sort((a, b) => b.n - a.n || b.c.creadaEn.localeCompare(a.c.creadaEn)).slice(0, max).map((v) => v.c)
}

export const nueva = (fecha: string, c: Pick<Comida, 'nombre' | 'kcal' | 'fuente'> & Partial<Comida>): Comida => ({
  tipo: 'comida', ml: null, cocine: null, ...c, kcal: Math.round(c.kcal), nombre: c.nombre.slice(0, 120), id: crypto.randomUUID(), fecha, creadaEn: new Date().toISOString(),
})

const digito = (sin: string) => (10 - ([...sin].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 ? 1 : 3), 0) % 10)) % 10

/** Un código de barras de producto, completo y con su dígito correcto, en 8 o 13 números. null si no lo es. */
export function leerCodigo(crudo: string, formato = ''): string | null {
  let c = crudo.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(c)) return null
  // UPC-E, el cortito de las latas de Estados Unidos: se desdobla al completo.
  if (formato === 'upc_e' && c.length === 8) {
    const [s, a, b, d, e, f, z, v] = c
    c = z <= '2' ? `${s}${a}${b}${z}0000${d}${e}${f}${v}` : z === '3' ? `${s}${a}${b}${d}00000${e}${f}${v}` : z === '4' ? `${s}${a}${b}${d}${e}00000${f}${v}` : `${s}${a}${b}${d}${e}${f}0000${z}${v}`
  }
  if (c.length === 12) c = `0${c}`
  if (c.length !== 8 && c.length !== 13) return null
  return digito(c.slice(0, -1)) === Number(c.at(-1)) ? c : null
}
