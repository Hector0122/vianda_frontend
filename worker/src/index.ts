// API de Vianda en un Worker con D1. Sin cuentas: todo /api/* exige la llave
// personal (secreto SYNC_TOKEN). Errores: `{ error }`.
import { WorkerEntrypoint } from 'cloudflare:workers'
import { alimento } from './alimentos'
import { isAuthorized } from './auth'
import { conCalorias, estimar } from './calorias'
import { comidasEntre, esFecha, guardarComida, hoyEn, leerComida, porDia, sumarDias, type DiaComido } from './comidas'
import { HttpError, type Env } from './env'
import { foto } from './foto'
import { guia, reposo } from './guia'
import { buscarMarcas, guardarMarca, porCodigo } from './marcas'
import { ACTIVIDADES, OBJETIVOS, porciones, type Perfil } from './porciones'
import { agregarProducto, cambiarProducto, GRUPOS, listarProductos, normalizar, type Grupo } from './productos'
import { cocinar, leerReceta, MODOS, type Modo, type Receta } from './recetas'
import { avisarQueCocino, avisarQueNo, mandarAVital } from './vital'

/** Lo que queda por hacer después de contestar. */
type Contexto = Pick<ExecutionContext, 'waitUntil'>

const DIAS_DIARIO = 30 // los que lleva el celular, para verlos sin señal

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const bad = (message: string) => new HttpError(400, message)

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>
  } catch {
    /* abajo */
  }
  throw bad('JSON inválido')
}

function leerPerfil(b: Record<string, unknown>): Perfil {
  const numero = (campo: string, min: number, max: number) => {
    const v = b[campo]
    if (typeof v !== 'number' || !(v >= min && v <= max)) throw bad(`${campo} debe estar entre ${min} y ${max}`)
    return v
  }
  const opcion = <T extends string>(campo: string, valores: readonly T[]) => {
    if (!valores.includes(b[campo] as T)) throw bad(`${campo} debe ser uno de: ${valores.join(', ')}`)
    return b[campo] as T
  }
  return {
    peso: numero('peso', 35, 300),
    altura: numero('altura', 130, 220),
    edad: numero('edad', 18, 100), // las fórmulas son para adultos
    actividad: opcion('actividad', ACTIVIDADES),
    objetivo: opcion('objetivo', OBJETIVOS),
  }
}

async function perfilGuardado(db: D1Database): Promise<Perfil | null> {
  const f = await db.prepare('SELECT datos FROM perfil WHERE id = 1').first<{ datos: string }>()
  return f ? (JSON.parse(f.datos) as Perfil) : null
}

async function route(req: Request, env: Env, path: string, ctx: Contexto): Promise<Response> {
  const { method } = req
  let m: RegExpMatchArray | null

  if (method === 'GET' && path === '/api/todo') {
    ctx.waitUntil(mandarAVital(env)) // lo que Vital no recibió antes
    const hoy = hoyEn()
    const [productos, { perfil, laGuia }, comidas, recetas] = await Promise.all([
      listarProductos(env.DB),
      perfilGuardado(env.DB).then(async (perfil) => ({ perfil, laGuia: await guia(env, perfil) })),
      comidasEntre(env.DB, sumarDias(hoy, -DIAS_DIARIO), sumarDias(hoy, 1)),
      env.DB.prepare('SELECT id, datos FROM recetas ORDER BY creada_en DESC').all<{ id: string; datos: string }>(),
    ])
    const guardadas = recetas.results.map((r) => ({ id: r.id, ...(leerReceta(JSON.parse(r.datos)) as Receta) }))
    return json({ productos, perfil, porciones: porciones(perfil), guia: laGuia, comidas, recetas: await conCalorias(env, guardadas, false) })
  }

  if (method === 'POST' && path === '/api/productos') {
    const { nombre } = await readBody(req)
    if (typeof nombre !== 'string' || !normalizar(nombre) || nombre.length > 60) throw bad('nombre debe ser texto de hasta 60 caracteres')
    return json(await agregarProducto(env.DB, nombre.trim()), 201)
  }
  if ((m = path.match(/^\/api\/productos\/([\w-]+)$/))) {
    if (method === 'PATCH') {
      const { hay, grupo } = await readBody(req)
      if (hay === undefined && grupo === undefined) throw bad('Nada que cambiar')
      if (hay !== undefined && typeof hay !== 'boolean') throw bad('hay debe ser true o false')
      if (grupo !== undefined && !GRUPOS.includes(grupo as Grupo)) throw bad(`grupo debe ser uno de: ${GRUPOS.join(', ')}`)
      if (!(await cambiarProducto(env.DB, m[1], { hay, grupo: grupo as Grupo | undefined }))) throw new HttpError(404, 'Ese producto ya no existe')
      return json({ ok: true })
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM productos WHERE id = ?').bind(m[1]).run()
      return json({ ok: true })
    }
  }

  if (method === 'PUT' && path === '/api/perfil') {
    const perfil = leerPerfil(await readBody(req))
    await env.DB.prepare('INSERT INTO perfil (id, datos) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET datos = excluded.datos').bind(JSON.stringify(perfil)).run()
    return json({ perfil, porciones: porciones(perfil), guia: await guia(env, perfil) })
  }

  if (method === 'POST' && path === '/api/cocinar') {
    const { antojo, modo = 'casa' } = await readBody(req)
    if (antojo !== undefined && (typeof antojo !== 'string' || antojo.length > 100)) throw bad('antojo debe ser texto de hasta 100 caracteres')
    if (!MODOS.includes(modo as Modo)) throw bad(`modo debe ser uno de: ${MODOS.join(', ')}`)
    const recetas = await cocinar(env, modo as Modo, await listarProductos(env.DB), porciones(await perfilGuardado(env.DB)), antojo?.trim() || null)
    return json({ recetas: await conCalorias(env, recetas, true) })
  }

  if (method === 'GET' && path === '/api/foto') {
    const platillo = new URL(req.url).searchParams.get('platillo')?.trim()
    if (!platillo || platillo.length > 500) throw bad('platillo debe ser texto de hasta 500 caracteres')
    return foto(env, platillo)
  }

  if (method === 'POST' && path === '/api/recetas') {
    const receta = leerReceta(await readBody(req))
    if (!receta) throw bad('Receta inválida')
    const id = crypto.randomUUID()
    await env.DB.prepare('INSERT INTO recetas (id, datos, creada_en) VALUES (?, ?, ?)').bind(id, JSON.stringify(receta), new Date().toISOString()).run()
    const [conSuyas] = await conCalorias(env, [receta], true)
    return json({ id, ...conSuyas }, 201)
  }
  if (method === 'DELETE' && (m = path.match(/^\/api\/recetas\/([\w-]+)$/))) {
    await env.DB.prepare('DELETE FROM recetas WHERE id = ?').bind(m[1]).run()
    return json({ ok: true })
  }

  if ((m = path.match(/^\/api\/comidas\/([\w-]{8,64})$/))) {
    if (method === 'PUT') {
      const comida = leerComida(m[1], await readBody(req))
      const guardar = guardarComida(env.DB, comida)
      if (comida.cocine) {
        await env.DB.batch([guardar, avisarQueCocino(env.DB, comida.id, comida.fecha, comida.cocine)])
        ctx.waitUntil(mandarAVital(env))
      } else await guardar.run()
      return json(comida)
    }
    if (method === 'DELETE') {
      const borrar = env.DB.prepare('DELETE FROM comidas WHERE id = ?').bind(m[1])
      const era = await env.DB.prepare('SELECT fecha, cocine FROM comidas WHERE id = ?').bind(m[1]).first<{ fecha: string; cocine: string | null }>()
      if (era?.cocine) {
        await env.DB.batch([borrar, avisarQueNo(env.DB, m[1], era.fecha, era.cocine)])
        ctx.waitUntil(mandarAVital(env))
      } else await borrar.run()
      return json({ ok: true })
    }
  }

  if ((m = path.match(/^\/api\/productos\/([\w-]+)$/))) {
    if (method === 'PATCH') {
      const { hay, grupo } = await readBody(req)
      if (hay === undefined && grupo === undefined) throw bad('Nada que cambiar')
      if (hay !== undefined && typeof hay !== 'boolean') throw bad('hay debe ser true o false')
      if (grupo !== undefined && !GRUPOS.includes(grupo as Grupo)) throw bad(`grupo debe ser uno de: ${GRUPOS.join(', ')}`)
      if (!(await cambiarProducto(env.DB, m[1], { hay, grupo: grupo as Grupo | undefined }))) throw new HttpError(404, 'Ese producto ya no existe')
      return json({ ok: true })
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM productos WHERE id = ?').bind(m[1]).run()
      return json({ ok: true })
    }
  }

  if (method === 'PUT' && path === '/api/perfil') {
    const perfil = leerPerfil(await readBody(req))
    await env.DB.prepare('INSERT INTO perfil (id, datos) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET datos = excluded.datos').bind(JSON.stringify(perfil)).run()
    return json({ perfil, porciones: porciones(perfil), guia: await guia(env, perfil) })
  }

  if (method === 'POST' && path === '/api/cocinar') {
    const { antojo, modo = 'casa' } = await readBody(req)
    if (antojo !== undefined && (typeof antojo !== 'string' || antojo.length > 100)) throw bad('antojo debe ser texto de hasta 100 caracteres')
    if (!MODOS.includes(modo as Modo)) throw bad(`modo debe ser uno de: ${MODOS.join(', ')}`)
    const recetas = await cocinar(env, modo as Modo, await listarProductos(env.DB), porciones(await perfilGuardado(env.DB)), antojo?.trim() || null)
    return json({ recetas: await conCalorias(env, recetas, true) })
  }

  if (method === 'GET' && path === '/api/foto') {
    const platillo = new URL(req.url).searchParams.get('platillo')?.trim()
    if (!platillo || platillo.length > 500) throw bad('platillo debe ser texto de hasta 500 caracteres')
    return foto(env, platillo)
  }

  if (method === 'POST' && path === '/api/recetas') {
    const receta = leerReceta(await readBody(req))
    if (!receta) throw bad('Receta inválida')
    const id = crypto.randomUUID()
    await env.DB.prepare('INSERT INTO recetas (id, datos, creada_en) VALUES (?, ?, ?)').bind(id, JSON.stringify(receta), new Date().toISOString()).run()
    const [conSuyas] = await conCalorias(env, [receta], true)
    return json({ id, ...conSuyas }, 201)
  }
  if (method === 'DELETE' && (m = path.match(/^\/api\/recetas\/([\w-]+)$/))) {
    await env.DB.prepare('DELETE FROM recetas WHERE id = ?').bind(m[1]).run()
    return json({ ok: true })
  }

  if ((m = path.match(/^\/api\/comidas\/([\w-]{8,64})$/))) {
    if (method === 'PUT') {
      const cuerpo = await readBody(req)
      const comida = leerComida(m[1], cuerpo)
      // `cocine`: el nombre de la receta, si la acaba de hacer. Eso también se anota en Vital.
      const { cocine } = cuerpo
      if (cocine !== undefined && (typeof cocine !== 'string' || !cocine.trim() || cocine.length > 100)) throw bad('cocine debe ser el nombre de la receta')
      const guardar = guardarComida(env.DB, comida)
      if (cocine) {
        await env.DB.batch([guardar, avisarQueCocino(env.DB, comida.id, comida.fecha, (cocine as string).trim())])
        ctx.waitUntil(mandarAVital(env))
      } else await guardar.run()
      return json(comida)
    }
    if (method === 'DELETE') {
      const cocine = new URL(req.url).searchParams.get('cocine')?.trim().slice(0, 100)
      const borrar = env.DB.prepare('DELETE FROM comidas WHERE id = ?').bind(m[1])
      if (cocine) {
        await env.DB.batch([borrar, avisarQueNo(env.DB, m[1], hoyEn(), cocine)])
        ctx.waitUntil(mandarAVital(env))
      } else await borrar.run()
      return json({ ok: true })
    }
  }

  if ((m = path.match(/^\/api\/producto\/(\d{8,14})$/))) {
    if (method === 'GET') {
      const producto = await porCodigo(env, m[1])
      if (!producto) throw new HttpError(404, 'Ese código no está en Open Food Facts. Escribe qué es y sus calorías; la próxima vez ya lo reconoce.')
      return json(producto)
    }
    if (method === 'PUT') {
      // Sus calorías, o a qué alimento de la tabla se parece.
      const { nombre, kcal, alimento: id } = await readBody(req)
      if (typeof nombre !== 'string' || !nombre.trim() || nombre.length > 100) throw bad('nombre debe ser texto de hasta 100 caracteres')
      const parecido = typeof id === 'string' ? alimento(id) : undefined
      if (id !== undefined && !parecido) throw bad('alimento no está en la tabla')
      if (!parecido && (typeof kcal !== 'number' || !(kcal >= 0 && kcal <= 5000))) throw bad('kcal debe estar entre 0 y 5000')
      const producto = { codigo: m[1], nombre: nombre.trim(), marca: null, kcal100: null, kcalUna: parecido ? null : Math.round(kcal as number), ...(parecido ? { alimento: parecido.id } : {}), unidad: 'g' as const, porcion: null, envase: null }
      await guardarMarca(env.DB, producto, true)
      return json(producto)
    }
  }

  if (method === 'GET' && path === '/api/marcas') {
    const q = new URL(req.url).searchParams.get('q')?.trim()
    if (!q || q.length < 2 || q.length > 60) throw bad('q debe ser texto de 2 a 60 caracteres')
    return json({ productos: await buscarMarcas(q) })
  }

  if (method === 'POST' && path === '/api/estimar') {
    const { texto } = await readBody(req)
    if (typeof texto !== 'string' || !texto.trim() || texto.length > 200) throw bad('texto debe ser de hasta 200 caracteres')
    try {
      return json(await estimar(env, texto.trim()))
    } catch (e) {
      if (e instanceof HttpError) throw e
      console.error('estimar: falló', String(e).slice(0, 200))
      throw new HttpError(502, 'No se pudo calcular. Intenta de nuevo o escribe las calorías a mano.')
    }
  }

  throw new HttpError(404, 'Ruta no encontrada')
}

/**
 * Lo que comió cada día, para el balance de Vital (service binding, entrypoint "Dias"). `cuerpo`
 * es de Mi plato, para calcular lo que gasta; null si no lo ha llenado. No es una ruta HTTP.
 */
export class Dias extends WorkerEntrypoint<Env> {
  async dias(desde: string, hasta: string): Promise<{ dias: DiaComido[]; cuerpo: { reposo: number; peso: number; altura: number } | null }> {
    if (!esFecha(desde) || !esFecha(hasta)) throw new Error('Fechas inválidas')
    const [dias, p] = await Promise.all([porDia(this.env.DB, desde, hasta), perfilGuardado(this.env.DB)])
    return { dias, cuerpo: p && { reposo: reposo(p), peso: p.peso, altura: p.altura } }
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: Contexto): Promise<Response> {
    const { pathname } = new URL(req.url)
    // run_worker_first solo manda /api/* aquí; esto cubre cualquier otra ruta.
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      if (!(await isAuthorized(req, env.SYNC_TOKEN))) throw new HttpError(401, 'Llave incorrecta')
      return await route(req, env, pathname, ctx)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      console.error(e)
      // El detalle queda en el log; al cliente no se le mandan internals.
      return json({ error: 'Error interno del servidor' }, 500)
    }
  },
} satisfies ExportedHandler<Env>
