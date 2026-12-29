import type { Env } from './env'
import { HttpError } from './env'
import { adivinarGrupo, normalizar, type Producto } from './productos'
import type { Porciones } from './porciones'

export const APARATOS = ['horno', 'microondas', 'ambos', 'ninguno'] as const

export interface Receta {
  nombre: string
  minutos: number
  aparato: (typeof APARATOS)[number]
  ingredientes: { producto: string; cantidad: string }[]
  /** Lo único que habría que comprar, o null. */
  comprar: string | null
  pasos: string[]
}

const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null)

/** Revisa la forma (viene de la IA o del cliente). null si no sirve. */
export function leerReceta(v: unknown): Receta | null {
  const r = v as Partial<Receta> | null
  if (!r || typeof r !== 'object') return null
  const nombre = texto(r.nombre, 100)
  const comprar = r.comprar === null || r.comprar === '' ? null : texto(r.comprar, 60)
  if (!nombre || (r.comprar && !comprar) || !APARATOS.includes(r.aparato!)) return null
  if (!Number.isInteger(r.minutos) || r.minutos! < 1 || r.minutos! > 120) return null
  if (!Array.isArray(r.ingredientes) || !r.ingredientes.length || r.ingredientes.length > 15) return null
  if (!Array.isArray(r.pasos) || !r.pasos.length || r.pasos.length > 10) return null
  const ingredientes = r.ingredientes.map((i) => ({ producto: texto(i?.producto, 60), cantidad: texto(i?.cantidad, 80) }))
  const pasos = r.pasos.map((p) => texto(p, 400))
  if (ingredientes.some((i) => !i.producto || !i.cantidad) || pasos.some((p) => !p)) return null
  return { nombre, minutos: r.minutos!, aparato: r.aparato!, ingredientes: ingredientes as Receta['ingredientes'], comprar: comprar ?? null, pasos: pasos as string[] }
}

const NO_TENGO = /\b(estufa|sarten|olla|hornilla|comal|licuadora|vaporera)\b/

const CARNE = /\b(pollo|pechuga|muslo|pierna|alita|milanesa|carne|molida|bistec|arrachera|res|cerdo|puerco|chuleta|costilla|pavo|higado|hamburguesa|chorizo|tocino|pescado|filete|tilapia|salmon|camaron)(?:e?s)?\b/g
const YA_COCIDA = /\b(rostizad[oa]|cocid[oa]|enlatad[oa]|lata|consome|caldo|sopa|maruchan)\b/
const RAPIDA = /\b(pescado|filete|tilapia|salmon|camaron(es)?|tocino)\b/
const DELGADA = /\b(tiras?|tiritas|cubos?|cubitos|trozos?|trocitos|fajitas?|delgad[oa]s?|aplanad[oa]s?|milanesas?|bistec|molida)\b/
const carnes = (s: string) => [...s.matchAll(CARNE)].map((m) => m[1])

/** La carne cruda va al horno a 180 °C o más, en un paso que la nombre: 12 min si antes se cortó, 25 entera. Ante la duda, se descarta. */
function bienCocida(clave: string, pasos: string[]): boolean {
  const suyas = carnes(clave)
  if (!suyas.length || YA_COCIDA.test(clave)) return true
  const esSuya = (texto: string) => carnes(normalizar(texto)).some((c) => suyas.includes(c))
  // Solo cuenta lo que se dice antes del tiempo: "hornea 12 min y corta en tiras" es una pieza entera.
  const cortada = (antes: string) => DELGADA.test(clave) || antes.split(/[.;]/).some((frase) => esSuya(frase) && DELGADA.test(normalizar(frase)))
  const minimo = (antes: string) => (RAPIDA.test(clave) ? 8 : cortada(antes) ? 12 : 25)
  const caliente = pasos.some((p) => [...p.matchAll(/(\d{3})\s*°/g)].some((m) => Number(m[1]) >= 180))
  return (
    caliente &&
    pasos.some((p, i) => {
      if (!/\b(horn|freidora)/.test(normalizar(p)) || !esSuya(p)) return false
      const previos = pasos.slice(0, i).join('. ')
      // De "12-15 min" cuenta el 12.
      const minutos = [...p.matchAll(/(\d+)(?:\s*(?:\p{Pd}|a|o)\s*\d+)?\s*min/giu)]
      return minutos.some((m) => Number(m[1]) >= minimo(`${previos}. ${p.slice(0, m.index)}`))
    })
  )
}

/** Por qué no se vale la receta, o null si cumple. La IA propone; estas reglas deciden. */
export function motivoRechazo(r: Receta, productos: Producto[]): string | null {
  const porClave = new Map(productos.map((p) => [normalizar(p.nombre), p]))
  const grupos = []
  for (const { producto } of r.ingredientes) {
    const p = porClave.get(normalizar(producto))
    if (!p?.hay || p.grupo === 'hogar') return `usa algo que no hay: ${producto}`
    grupos.push(p.grupo)
  }
  const compra = r.comprar && normalizar(r.comprar)
  if (compra) {
    if (porClave.get(compra)?.hay) return 'pide comprar algo que ya hay'
    grupos.push(porClave.get(compra)?.grupo ?? adivinarGrupo(compra))
  }
  if (!grupos.includes('proteina')) return 'sin proteína'
  if (!grupos.includes('verdura')) return 'sin verdura'
  if (grupos.filter((g) => g === 'ocasional').length > 1) return 'más de una cosa de vez en cuando'

  const cruda = [...r.ingredientes.map((i) => normalizar(i.producto)), compra || ''].find((c) => !bienCocida(c, r.pasos))
  if (cruda) return `carne mal cocida: ${cruda}`

  let resto = ` ${normalizar([r.nombre, ...r.pasos].join(' '))} `
  if (NO_TENGO.test(resto)) return 'pide un aparato que no hay'
  // Los pasos no deben colar algo que falta. Primero se quita lo que sí hay: "crema cacahuate" no es "crema".
  const largos = [...porClave].sort(([a], [b]) => b.length - a.length)
  for (const [clave, p] of largos) {
    if (p.hay || clave === compra) resto = resto.replaceAll(` ${clave} `, ' | ')
    else if (resto.includes(` ${clave} `)) return `menciona algo que no hay: ${p.nombre}`
  }
  return null
}

const SISTEMA = `Eres quien cocina en casa de una persona en México que quiere comer mejor sin complicarse. Propón 5 recetas distintas para UNA persona.

Equipo: SOLO un horno freidora de aire y un microondas. No hay estufa, sartén, olla, comal ni licuadora.

Reglas:
- "ingredientes": solo productos de la lista "hay", con el nombre exacto. No menciones en los pasos nada que no esté ahí.
- Cada receta lleva al menos una proteína y al menos una verdura. La fruta cuenta como verdura solo en desayunos o colaciones.
- Máximo un producto del grupo "ocasional" por receta, y mejor ninguno.
- Cuatro recetas con "comprar": null. La quinta pide comprar una sola cosa fresca y barata que la mejore mucho. Si en "hay" falta proteína o verdura, todas piden comprarla.
- Usa las porciones indicadas. Escribe las cantidades en medidas de casa (piezas, tazas, cucharadas, palmas, puños), sin calorías ni gramos.
- Si hay "antojo", al menos 4 de las 5 recetas lo cumplen de verdad (si pide dulce, son dulces; si pide un producto que hay, lo llevan). Dale una versión más completa: por ejemplo, a una sopa instantánea agrégale huevo y verdura y usa medio sobre. No regañes.
- Que las combinaciones sepan bien y sean comida normal. No fuerces ingredientes raros.
- Máximo 30 minutos. De 3 a 6 pasos cortos, de "tú", con temperatura en °C y minutos.

- En el microondas indica minutos, nunca °C; uno o dos huevos batidos tardan de 1 a 3 min en total, revolviendo a la mitad. Las cantidades no se contradicen: "medio sobre", no "1 sobre (media porción)".

Seguridad: toda carne cruda se corta en tiras o cubos ANTES de hornearla, y se cocina SIEMPRE en el horno, nunca en el microondas, tampoco en sopas: primero se hornea y luego se agrega. El paso que la hornea la nombra y dice temperatura y minutos totales: "Hornea las tiras de pollo a 190 °C por 12-15 min, volteando a la mitad". Mínimo 180 °C y 12 min; pescado y camarón, 8 min. En el microondas el huevo siempre va batido, nunca con cascarón ni entero. Nada de metal ni aluminio en el microondas.

Responde SOLO con JSON: {"recetas": [{"nombre": string, "minutos": entero, "aparato": "horno" | "microondas" | "ambos" | "ninguno", "ingredientes": [{"producto": string, "cantidad": string}], "comprar": string | null, "pasos": [string]}]}`

const objeto = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const esquema = (nombres: string[]) =>
  objeto({
    recetas: {
      type: 'array',
      items: objeto({
        nombre: { type: 'string' },
        minutos: { type: 'integer' },
        aparato: { type: 'string', enum: APARATOS },
        ingredientes: { type: 'array', items: objeto({ producto: { type: 'string', enum: nombres }, cantidad: { type: 'string' } }) },
        comprar: { type: ['string', 'null'] },
        pasos: { type: 'array', items: { type: 'string' } },
      }),
    },
  })

async function pedirAGroq(env: Env, entrada: unknown, nombres: string[]): Promise<unknown[]> {
  const res = await fetch(env.GROQ_URL ?? 'https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      temperature: 0.7,
      // El razonamiento cuenta contra este tope, y Groq lo cuenta completo contra el límite por minuto.
      max_completion_tokens: 4000,
      reasoning_effort: 'low',
      response_format: { type: 'json_schema', json_schema: { name: 'recetas', strict: true, schema: esquema(nombres) } },
      messages: [
        { role: 'system', content: SISTEMA },
        { role: 'user', content: JSON.stringify(entrada) },
      ],
    }),
    signal: AbortSignal.timeout(25_000),
  })
  if (res.status === 429) throw new HttpError(429, 'Muchas consultas seguidas. Espera un minuto e intenta de nuevo.')
  if (!res.ok) throw new Error(`groq ${res.status} ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  const { recetas } = JSON.parse(data.choices?.[0]?.message?.content ?? '') as { recetas?: unknown }
  return Array.isArray(recetas) ? recetas : []
}

/** Hasta 3 recetas que cumplen las reglas. */
export async function cocinar(env: Env, productos: Producto[], porcion: Porciones, antojo: string | null): Promise<Receta[]> {
  if (!env.GROQ_API_KEY) throw new HttpError(503, 'Falta configurar GROQ_API_KEY en el Worker')
  const hay = productos.filter((p) => p.hay && p.grupo !== 'hogar')
  const tiene = (g: string) => hay.some((p) => p.grupo === g)
  if (!tiene('proteina') && !tiene('verdura')) throw new HttpError(422, 'No hay proteína ni verdura en casa. Toca ir por el mandado.')
  const maxCompras = tiene('proteina') && tiene('verdura') ? 1 : 3

  // Al servicio externo van las porciones, nunca el peso ni la edad.
  const entrada = {
    hay: hay.map(({ nombre, grupo }) => ({ nombre, grupo })),
    porcionPorComida: { proteina: `${porcion.palmas} palma(s)`, energia: `${porcion.punos} puño(s)`, verdura: 'medio plato' },
    ...(antojo ? { antojo } : {}),
  }
  for (let intento = 0; intento < 2; intento++) {
    let crudas: unknown[]
    try {
      crudas = await pedirAGroq(env, entrada, hay.map((p) => p.nombre))
    } catch (e) {
      if (e instanceof HttpError) throw e
      console.error('groq: falló', String(e))
      continue
    }
    const buenas: Receta[] = []
    for (const cruda of crudas) {
      const r = leerReceta(cruda)
      const motivo = r ? motivoRechazo(r, productos) : 'forma inválida'
      if (motivo) console.warn('receta descartada:', motivo)
      else buenas.push(r!)
    }
    const deCasa = buenas.filter((r) => !r.comprar)
    const conCompra = buenas.filter((r) => r.comprar).slice(0, maxCompras)
    const salida = [...deCasa.slice(0, 3 - Math.min(1, conCompra.length)), ...conCompra].slice(0, 3)
    if (salida.length) return salida
  }
  throw new HttpError(502, 'No salió ninguna receta buena. Intenta de nuevo.')
}
