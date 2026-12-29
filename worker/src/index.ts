// API de Vianda en un Worker con D1. Sin cuentas: todo /api/* exige la llave
// personal (secreto SYNC_TOKEN). Errores: `{ error }`.
import { isAuthorized } from './auth'
import { HttpError, type Env } from './env'
import { foto } from './foto'
import { ACTIVIDADES, OBJETIVOS, porciones, type Perfil } from './porciones'
import { agregarProducto, cambiarProducto, GRUPOS, listarProductos, normalizar, type Grupo } from './productos'
import { cocinar, leerReceta, MODOS, type Modo } from './recetas'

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

async function route(req: Request, env: Env, path: string): Promise<Response> {
  const { method } = req
  let m: RegExpMatchArray | null

  if (method === 'GET' && path === '/api/todo') {
    const [productos, perfil, recetas] = await Promise.all([
      listarProductos(env.DB),
      perfilGuardado(env.DB),
      env.DB.prepare('SELECT id, datos FROM recetas ORDER BY creada_en DESC').all<{ id: string; datos: string }>(),
    ])
    return json({ productos, perfil, porciones: porciones(perfil), recetas: recetas.results.map((r) => ({ id: r.id, ...leerReceta(JSON.parse(r.datos)) })) })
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
    return json({ perfil, porciones: porciones(perfil) })
  }

  if (method === 'POST' && path === '/api/cocinar') {
    const { antojo, modo = 'casa' } = await readBody(req)
    if (antojo !== undefined && (typeof antojo !== 'string' || antojo.length > 100)) throw bad('antojo debe ser texto de hasta 100 caracteres')
    if (!MODOS.includes(modo as Modo)) throw bad(`modo debe ser uno de: ${MODOS.join(', ')}`)
    return json({ recetas: await cocinar(env, modo as Modo, await listarProductos(env.DB), porciones(await perfilGuardado(env.DB)), antojo?.trim() || null) })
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
    return json({ id, ...receta }, 201)
  }
  if (method === 'DELETE' && (m = path.match(/^\/api\/recetas\/([\w-]+)$/))) {
    await env.DB.prepare('DELETE FROM recetas WHERE id = ?').bind(m[1]).run()
    return json({ ok: true })
  }

  throw new HttpError(404, 'Ruta no encontrada')
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url)
    // run_worker_first solo manda /api/* aquí; esto cubre cualquier otra ruta.
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      if (!(await isAuthorized(req, env.SYNC_TOKEN))) throw new HttpError(401, 'Llave incorrecta')
      return await route(req, env, pathname)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      console.error(e)
      // El detalle queda en el log; al cliente no se le mandan internals.
      return json({ error: 'Error interno del servidor' }, 500)
    }
  },
} satisfies ExportedHandler<Env>
