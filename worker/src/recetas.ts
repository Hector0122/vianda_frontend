import type { Env } from './env'
import { HttpError } from './env'
import { adivinarGrupo, normalizar, type Producto } from './productos'
import type { Porciones } from './porciones'

export const APARATOS = ['horno', 'microondas', 'ambos', 'ninguno'] as const

export const MODOS = ['casa', 'compras'] as const
export type Modo = (typeof MODOS)[number]

interface Porcion {
  producto: string
  cantidad: string
}

export interface Receta {
  nombre: string
  minutos: number
  aparato: (typeof APARATOS)[number]
  /** Lo que ya hay en casa. */
  ingredientes: Porcion[]
  /** Lo que habría que comprar. */
  faltan: Porcion[]
  pasos: string[]
  /** Cómo se ve el platillo, en inglés, para generar la foto. Las recetas viejas no la traen. */
  foto?: string
}

const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null)

function leerPorciones(v: unknown, max: number): Porcion[] | null {
  if (!Array.isArray(v) || v.length > max) return null
  const lista = v.map((i) => ({ producto: texto(i?.producto, 60), cantidad: texto(i?.cantidad, 80) }))
  return lista.every((i) => i.producto && i.cantidad) ? (lista as Porcion[]) : null
}

/** Revisa la forma (viene de la IA, del cliente o de la base). null si no sirve. */
export function leerReceta(v: unknown): Receta | null {
  const r = v as (Partial<Receta> & { comprar?: unknown }) | null
  if (!r || typeof r !== 'object') return null
  const nombre = texto(r.nombre, 100)
  const ingredientes = leerPorciones(r.ingredientes, 15)
  // Las recetas guardadas antes de "Ir de compras" traen `comprar`: un solo producto o null.
  const viejo = texto(r.comprar, 60)
  const faltan = leerPorciones(r.faltan ?? (viejo ? [{ producto: viejo, cantidad: 'lo necesario' }] : []), 5)
  if (!nombre || !ingredientes || !faltan || !(ingredientes.length + faltan.length) || !APARATOS.includes(r.aparato!)) return null
  if (!Number.isInteger(r.minutos) || r.minutos! < 1 || r.minutos! > 120) return null
  if (!Array.isArray(r.pasos) || !r.pasos.length || r.pasos.length > 10) return null
  const pasos = r.pasos.map((p) => texto(p, 400))
  if (pasos.some((p) => !p)) return null
  return { nombre, minutos: r.minutos!, aparato: r.aparato!, ingredientes, faltan, pasos: pasos as string[], foto: texto(r.foto, 500) ?? undefined }
}

const NO_TENGO = /\b(estufa|sarten|olla|hornilla|comal|licuadora|vaporera)\b/

const CARNE = /\b(pollo|pechuga|muslo|pierna|alita|milanesa|carne|molida|bistec|arrachera|res|cerdo|puerco|chuleta|costilla|pavo|higado|hamburguesa|chorizo|tocino|pescado|filete|tilapia|salmon|camaron)(?:e?s)?\b/g
const YA_COCIDA = /\b(rostizad[oa]|cocid[oa]|enlatad[oa]|lata|consome|caldo|sopa|maruchan)\b/
const RAPIDA = /\b(pescado|filete|tilapia|salmon|camaron(es)?|tocino)\b/
const DELGADA = /\b(tiras?|tiritas|cubos?|cubitos|trozos?|trocitos|fajitas?|delgad[oa]s?|aplanad[oa]s?|milanesas?|bistec|molida)\b/
const carnes = (s: string) => [...s.matchAll(CARNE)].map((m) => m[1])

const PIEZA = 'tiras|tiritas|cubos|cubitos|trozos|trocitos|fajitas'
const sinAcentos = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/**
 * "Corta la pechuga en tiras" y, en otro paso, "Hornea las tiras … 12 min": los minutos de esas tiras, o null.
 * Si otra cosa también va en tiras no se sabe cuáles son, y no cuenta.
 */
function minutosDePiezas(paso: string, previos: string, esSuya: (texto: string) => boolean): number | null {
  const horneado = new RegExp(`\\bhorne\\w* (?:las|los) (${PIEZA})(?=\\s*(?:[,(\\d]|(?:a|en|por|durante) ))(.*)`).exec(sinAcentos(paso))
  if (!horneado) return null
  const [, pieza, resto] = horneado
  const antes = sinAcentos(previos)
  const cortes = antes.split(/[.;,]| y /).filter((f) => new RegExp(`\\ben ${pieza}\\b`).test(f))
  // Entre la carne y "en tiras" no cabe otra comida: "pollo con papas en cubos" no dice qué son los cubos.
  const deCarne = cortes.filter((f) => new RegExp(`^\\W*(?:\\w+ )?(?:el |la |los |las )?(?:\\w+)(?: de \\w+)?(?: crud[oa]s?)? en ${pieza}\\b`).test(f) && esSuya(f))
  if (!cortes.length || deCarne.length < cortes.length) return null
  for (const [, otra] of `${antes} ${sinAcentos(paso)}`.matchAll(new RegExp(`\\b${pieza}(?: \\w+)? de (\\w+)`, 'g'))) if (!/^\d/.test(otra) && !esSuya(otra)) return null
  const minutos = /(\d+)(?:\s*(?:\p{Pd}|a|o)\s*\d+)?\s*min/u.exec(resto)
  return minutos && Number(minutos[1])
}

/** La carne cruda va al horno a 180 °C o más, en un paso que la nombre (o a sus tiras o cubos): 12 min si antes se cortó, 25 entera. Ante la duda, se descarta. */
function bienCocida(clave: string, pasos: string[]): boolean {
  const suyas = carnes(clave)
  if (!suyas.length || YA_COCIDA.test(clave)) return true
  const esSuya = (texto: string) => carnes(normalizar(texto)).some((c) => suyas.includes(c))
  // Solo cuenta lo que se dice antes del tiempo: "hornea 12 min y corta en tiras" es una pieza entera.
  const cortada = (antes: string) => DELGADA.test(clave) || antes.split(/[.;]/).some((frase) => esSuya(frase) && DELGADA.test(normalizar(frase)))
  const minimo = (antes: string) => (RAPIDA.test(clave) ? 8 : cortada(antes) ? 12 : 25)
  // De "150-180 °C" cuenta el 150.
  const grados = (s: string) => [...s.matchAll(/(\d+)(?:\s*(?:\p{Pd}|a|o)\s*\d+)?\s*°/gu)].map((m) => Number(m[1]))
  return pasos.some((p, i) => {
    const previos = pasos.slice(0, i).join('. ')
    // La temperatura es la de ese paso o, si no la dice, la última que se puso (el precalentado).
    const suyos = grados(p)
    const temperaturas = suyos.length ? suyos : grados(previos).slice(-1)
    if (!temperaturas.length || temperaturas.some((t) => t < 180)) return false
    if (!esSuya(p)) return (minutosDePiezas(p, previos, esSuya) ?? 0) >= minimo(previos)
    if (!/\b(horn|freidora)/.test(normalizar(p))) return false
    // De "12-15 min" cuenta el 12.
    const minutos = [...p.matchAll(/(\d+)(?:\s*(?:\p{Pd}|a|o)\s*\d+)?\s*min/giu)]
    return minutos.some((m) => Number(m[1]) >= minimo(`${previos}. ${p.slice(0, m.index)}`))
  })
}

const HUEVO = /\bhuevos?\b/
const DULCE = /\b(gelatina|mermelada|chocolate|helado|galleta)s?\b/
const SALADO = /\b(pollo|pechuga|carne|molida|bistec|res|cerdo|pavo|chorizo|tocino|jamon|salchicha|pescado|filete|atun|sardina|camaron(es)?|frijol(es)?|lenteja|garbanzo|maruchan|sopa|consome|salsa|valentina|mayonesa|mostaza|catsup|aderezo|crutones|totopos|papas?|pure|arroz|lechuga|jitomate|tomate|cebolla|zanahoria|calabacita|brocoli|espinaca|nopal(es)?|pepino|chile|pimiento|champinon(es)?|coliflor|repollo|ejote|chayote|verdura|apio|chicharo|acelga|aguacate)s?\b/

/** Tras aparecer el huevo, algo lo calienta 1 min o más. "Calienta el arroz 2 min" no cuenta; en un pan, el huevo va en la masa y sí cuenta. */
function huevoCocido(pasos: string[], pan: boolean): boolean {
  const textos = pasos.map(sinAcentos)
  const primero = textos.findIndex((t) => HUEVO.test(t))
  // De "1-2 min" cuenta el 1; los tiempos de un paso se suman: "1 min, revuelve, y 1 min más".
  const minutos = (t: string) =>
    [...t.matchAll(/(\d+)(?:\s*(?:\p{Pd}|a|o)\s*\d+)?\s*(min|seg|s\b)/gu)].reduce((suma, [, n, unidad]) => suma + (unidad === 'min' ? Number(n) : Number(n) / 60), 0)
  return textos.some((t, i) => {
    if (i < primero || !/\b(microond|horno|horne(?!ad)|freidora|cocina)/.test(t)) return false
    if (/\bcuaj/.test(t)) return minutos(t) >= 1
    const huevo = t.search(HUEVO)
    if (huevo >= 0) return minutos(t.slice(huevo)) >= 1
    return (pan || !/\b(calienta|cocina|hornea|tuesta|dora|saltea|asa)\w* (el|la|los|las) (?!mezcla|preparacion|tazon|molde|taza)/.test(t)) && minutos(t) >= 1
  })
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
  const compras = r.faltan.map((f) => normalizar(f.producto))
  for (const c of compras) {
    if (porClave.get(c)?.hay) return 'pide comprar algo que ya hay'
    const grupo = porClave.get(c)?.grupo ?? adivinarGrupo(c)
    if (grupo === 'hogar') return `eso no se come: ${c}`
    grupos.push(grupo)
  }
  const usados = [...r.ingredientes.map((i) => normalizar(i.producto)), ...compras]
  const gelatina = usados.some((u) => /\bgelatinas?\b/.test(u))
  // Pan, panqué, hot cakes… (clave "harina trigo", no "tortillas harina").
  const pan = usados.some((u) => /^harina\b/.test(u)) && !usados.some((u) => SALADO.test(u))
  // Son antojo, no comida completa.
  if (!gelatina && !pan && !grupos.includes('proteina')) return 'sin proteína'
  if (!pan && !grupos.includes('verdura')) return 'sin verdura'
  if (grupos.filter((g) => g === 'ocasional').length > 1) return 'más de una cosa de vez en cuando'

  const conHuevo = usados.some((u) => HUEVO.test(u))
  if (usados.some((u) => DULCE.test(u)) && (usados.some((u) => SALADO.test(u)) || (conHuevo && (gelatina || /\brevuelt/.test(sinAcentos([r.nombre, ...r.pasos].join(' ')))))))
    return 'mezcla dulce con salado'
  if (gelatina && !r.pasos.some((p) => /refri/i.test(p) && (/toda la noche/i.test(p) || Number(/(\d+)[^.;]*?\bh(oras?)?\b/i.exec(p)?.[1]) >= 2))) return 'gelatina sin tiempo para cuajar'

  const cruda = usados.find((c) => !bienCocida(c, r.pasos))
  if (cruda) return `carne mal cocida: ${cruda}`

  let resto = ` ${normalizar([r.nombre, ...r.pasos].join(' '))} `
  if (NO_TENGO.test(resto)) return 'pide un aparato que no hay'
  // Los pasos no deben colar algo que falta. Primero se quita lo que sí hay: "crema cacahuate" no es "crema".
  const largos = [...porClave].sort(([a], [b]) => b.length - a.length)
  for (const [clave, p] of largos) {
    // Si pide "crema ácida", los pasos pueden decir solo "crema".
    if (p.hay || compras.some((c) => ` ${c} `.includes(` ${clave} `))) resto = resto.replaceAll(` ${clave} `, ' | ')
    else if (resto.includes(` ${clave} `)) return `menciona algo que no hay: ${p.nombre}`
  }
  if (conHuevo && !huevoCocido(r.pasos, pan)) return 'huevo sin cocer'
  return null
}

const sistema = (modo: Modo) => `Eres quien cocina en casa de una persona en México que quiere comer mejor sin complicarse. Propón 5 recetas distintas para UNA persona.

Equipo: SOLO un horno freidora de aire chico, de 12 litros, y un microondas. No hay estufa, sartén, olla, comal ni licuadora. El refri es chico.
Para el horno SOLO hay un molde redondo de 22 cm y 2 parrillas. No hay charola, refractario, molde de muffins ni de panqué. Lo que escurre, es chico o lleva masa va en el molde; lo demás, en la parrilla. Todo en una sola capa y en una sola tanda. En el microondas se usan tazas y platos hondos.

Reglas:
- "ingredientes": solo productos de la lista "hay", con el nombre exacto.
${
  modo === 'casa'
    ? '- "faltan": siempre []. La persona no va a salir a comprar: no menciones nada que no esté en "hay".'
    : '- "faltan": de 1 a 5 cosas que NO están en "hay" y habría que comprar; NUNCA vacío, aunque alcance con lo que hay: agrega algo fresco que la mejore. Lo que no esté en "hay" va aquí, no en "ingredientes". Van con nombre corto y sin cantidad en "producto" ("Aguacate"). Cosas frescas, baratas y fáciles de hallar en un súper de México. La persona quiere salir de lo mismo: propón platillos antojables y variados, aprovechando lo que ya hay cuando quede bien.\n- Todo lo que usen los pasos debe estar en "ingredientes" o en "faltan".'
}
- Cada receta lleva al menos una proteína y al menos una verdura (la gelatina, solo fruta; el pan o panqué, ninguna).
- Si hay harina, o la pide el antojo, una de las 3 primeras recetas es algo horneado de verdad con lo que haya (harina, huevo, leche, azúcar, vainilla, polvo para hornear, avena, fruta): panqué de plátano, pastel de avena y manzana, bisquets, pan dulce o panqué en taza. Si el antojo es dulce o pan, al menos 3 de las 5. Lleva cantidades en tazas y cucharadas que de verdad den una masa, y poca, porque es para una persona. En el molde de 22 cm: máximo 1 taza de harina y 1 o 2 huevos; sale bajito, a 160-170 °C por 15-25 min, y di que lo que sobre se guarda. Para una sola porción, en taza al microondas: 3 o 4 cucharadas de harina, 1 a 2 min. Di cómo saber que ya está: "al picarlo con un palillo sale limpio". La fruta cuenta como verdura solo en desayunos o colaciones.
- Máximo un producto del grupo "ocasional" por receta, y mejor ninguno.
- Usa las porciones indicadas: es comida para UNA persona, de una sola vez. Escribe las cantidades en medidas de casa (piezas, tazas, cucharadas, palmas, puños), sin calorías ni gramos.
- Si hay "antojo", las 5 recetas lo cumplen de verdad: si pide dulce, son dulces; si pide un producto, las 5 lo llevan como protagonista, preparado de 5 formas distintas. ${
  modo === 'casa' ? 'Si ese producto no está en "hay", usa lo más parecido que sí haya.' : 'Si ese producto no está en "hay", va en "faltan" de las 5, y no lo cambies por otra proteína que ya haya.'
} Dale una versión más completa: por ejemplo, a una sopa instantánea agrégale huevo y verdura y usa medio sobre. No regañes.
- Que las combinaciones sepan bien y sean comida normal. No fuerces ingredientes raros ni juntes cosas solo porque las hay.
- No mezcles dulce con salado: gelatina, mermelada, chocolate o galletas nunca van con huevo revuelto, verduras, carnes, embutidos, salsas ni sopas.
- La gelatina es solo postre: con fruta, y si acaso leche, crema o yogur. No necesita proteína. Se disuelve en agua caliente y se refrigera al menos 4 horas; dilo en los pasos (esas horas no cuentan en "minutos"). Ya servida, nunca va al microondas ni al horno.
- Máximo 30 minutos; si es algo horneado con harina, 45. De 3 a 6 pasos cortos, de "tú", con temperatura en °C y minutos.

- En el microondas indica minutos, nunca °C; uno o dos huevos batidos tardan de 1 a 3 min en total, revolviendo a la mitad. Las cantidades no se contradicen: "medio sobre", no "1 sobre (media porción)".

- "foto": en inglés, de 10 a 25 palabras, cómo se ve el platillo ya servido, para generar su foto. Di la forma del platillo y si va en plato o tazón, y nombra solo comida que sí lleva: "Bowl of instant ramen soup with scrambled egg and mixed vegetables".

Seguridad: toda carne cruda se corta en tiras o cubos ANTES de hornearla, y se cocina SIEMPRE en el horno, nunca en el microondas, tampoco en sopas: primero se hornea y luego se agrega. El paso que la hornea la nombra y dice temperatura y minutos totales: "Hornea las tiras de pollo a 190 °C por 12-15 min, volteando a la mitad", nunca solo "Hornea las tiras" ni "Hornea 12 min". Mínimo 180 °C y 12 min; pescado y camarón, 8 min. El huevo siempre se cocina hasta que cuaje por completo, sin partes líquidas, y el paso que lo cocina lo nombra y dice los minutos. En el microondas siempre va batido, nunca con cascarón ni entero. Nada de metal ni aluminio en el microondas.

Responde SOLO con JSON: {"recetas": [{"nombre": string, "minutos": entero, "aparato": "horno" | "microondas" | "ambos" | "ninguno", "faltan": [{"producto": string, "cantidad": string}], "ingredientes": [{"producto": string, "cantidad": string}], "pasos": [string], "foto": string}]}`

const objeto = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const lista = { type: 'array', items: objeto({ producto: { type: 'string' }, cantidad: { type: 'string' } }) }
// Sin enum de productos: Groq rechaza la respuesta entera si uno no coincide. `acomodar` y las reglas lo revisan receta por receta.
// "faltan" va antes para que la IA piense primero en qué comprar.
const esquema = objeto({
  recetas: {
    type: 'array',
    items: objeto({
      nombre: { type: 'string' },
      minutos: { type: 'integer' },
      aparato: { type: 'string', enum: APARATOS },
      faltan: lista,
      ingredientes: lista,
      pasos: { type: 'array', items: { type: 'string' } },
      foto: { type: 'string' },
    }),
  },
})

async function pedirAGroq(env: Env, modo: Modo, entrada: object): Promise<unknown[]> {
  const res = await fetch(env.GROQ_URL ?? 'https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      temperature: 0.7,
      // El razonamiento cuenta contra este tope, y Groq lo cuenta completo contra el límite por minuto.
      max_completion_tokens: 4000,
      reasoning_effort: 'low',
      response_format: { type: 'json_schema', json_schema: { name: 'recetas', strict: true, schema: esquema } },
      messages: [
        { role: 'system', content: sistema(modo) },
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

/** La IA a veces confunde lo que hay con lo que falta: cada cosa se pasa a su lugar en vez de perder la receta. */
function acomodar(r: Receta, hay: Producto[]): Receta {
  const enCasa = new Map(hay.map((p) => [normalizar(p.nombre), p.nombre]))
  const todo = [...new Map([...r.ingredientes, ...r.faltan].map((i) => [normalizar(i.producto), i]))]
  return {
    ...r,
    ingredientes: todo.filter(([clave]) => enCasa.has(clave)).map(([clave, i]) => ({ ...i, producto: enCasa.get(clave)! })),
    faltan: todo.filter(([clave]) => !enCasa.has(clave)).map(([, i]) => i),
  }
}

/** Primero las que llevan lo que se antojó: la IA a veces las deja al final y solo se muestran 3. */
function primeroElAntojo(recetas: Receta[], antojo: string | null): Receta[] {
  const palabras = normalizar(antojo ?? '').split(' ').filter((p) => p.length > 3)
  const lleva = (r: Receta) => {
    const suyo = normalizar([r.nombre, ...[...r.ingredientes, ...r.faltan].map((i) => i.producto)].join(' '))
    return Number(palabras.some((p) => suyo.includes(p)))
  }
  return recetas.toSorted((a, b) => lleva(b) - lleva(a))
}

/** Hasta 3 recetas que cumplen las reglas. "casa": sin comprar nada. "compras": pueden faltar hasta 5 cosas. */
export async function cocinar(env: Env, modo: Modo, productos: Producto[], porcion: Porciones, antojo: string | null): Promise<Receta[]> {
  if (!env.GROQ_API_KEY) throw new HttpError(503, 'Falta configurar GROQ_API_KEY en el Worker')
  const hay = productos.filter((p) => p.hay && p.grupo !== 'hogar')
  const tiene = (g: string) => hay.some((p) => p.grupo === g)
  if (modo === 'casa' && !(tiene('proteina') && tiene('verdura')))
    throw new HttpError(422, `No hay ${tiene('verdura') ? 'proteína' : 'verdura ni fruta'} en casa. Prueba con "Ir de compras".`)

  // Al servicio externo van las porciones, nunca el peso ni la edad.
  const entrada = {
    hay: hay.map(({ nombre, grupo }) => ({ nombre, grupo })),
    porcionPorComida: { proteina: `${porcion.palmas} palma(s)`, energia: `${porcion.punos} puño(s)`, verdura: 'medio plato' },
    ...(antojo ? { antojo } : {}),
  }
  for (let intento = 0; intento < 2; intento++) {
    let crudas: unknown[]
    try {
      crudas = await pedirAGroq(env, modo, entrada)
    } catch (e) {
      if (e instanceof HttpError) throw e
      console.error('groq: falló', String(e))
      continue
    }
    const buenas: Receta[] = []
    for (const cruda of crudas) {
      const leida = leerReceta(cruda)
      const r = leida && leerReceta(acomodar(leida, hay)) // otra vez: al mover pueden pasarse del tope
      const motivo = !r ? 'forma inválida' : modo === 'casa' && r.faltan.length ? 'pide comprar' : motivoRechazo(r, productos)
      if (motivo) console.warn('receta descartada:', motivo)
      else buenas.push(r!)
    }
    // En "compras" se prefieren las que piden algo; si ninguna pide, mejor esas que un error.
    const conCompra = buenas.filter((r) => r.faltan.length)
    if (buenas.length) return primeroElAntojo(conCompra.length ? conCompra : buenas, antojo).slice(0, 3)
  }
  throw new HttpError(502, 'No salió ninguna receta buena. Intenta de nuevo.')
}
