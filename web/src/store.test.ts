// Marcar productos sin señal: se ve al instante, sobrevive a cerrar la app y se manda al volver.
import { afterEach, beforeEach, vi } from 'vitest'
import type { Producto } from './types'

let mem: Record<string, string>
let red: 'ok' | 'sin-senal' | number
let servidor: Producto[]
let parches: [string, unknown][]
let alParchar: (() => void) | undefined
let diario: string[]

beforeEach(() => {
  vi.resetModules()
  mem = { 'vianda.llave': 'k' }
  red = 'ok'
  servidor = ['a', 'b'].map((id) => ({ id, nombre: id, grupo: 'extra', hay: false }))
  parches = []
  alParchar = undefined
  diario = []
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem[k] ?? null,
    setItem: (k: string, v: string) => void (mem[k] = v),
    removeItem: (k: string) => void delete mem[k],
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (red === 'sin-senal') throw new TypeError('Failed to fetch')
    if (typeof red === 'number') return Response.json({ error: 'no' }, { status: red })
    if (init.method === 'PATCH') {
      const id = url.split('/').pop()!
      const cambio = JSON.parse(String(init.body))
      parches.push([id, cambio])
      servidor = servidor.map((p) => (p.id === id ? { ...p, ...cambio } : p))
      alParchar?.()
      return Response.json({ ok: true })
    }
    if (url.includes('/comidas/')) {
      diario.push(`${init.method} ${url.split('/').pop()}`)
      return Response.json({ ok: true })
    }
    return Response.json({ productos: servidor, perfil: null, porciones: { palmas: 1, punos: 1 }, guia: null, comidas: [], recetas: [] })
  })
})
afterEach(() => vi.unstubAllGlobals())

const hay = (s: typeof import('./store')) => s.getEstado().datos!.productos.map((p) => p.hay)

it('sin señal queda pendiente y se manda junto al volver, aunque se cierre la app', async () => {
  let s = await import('./store')
  await s.refrescar()
  red = 'sin-senal'
  await s.cambiarProducto('a', { hay: true })
  await s.cambiarProducto('a', { grupo: 'verdura' })
  expect(hay(s)).toEqual([true, false])
  expect(s.getEstado().sinSenal).toBe(true)

  vi.resetModules()
  s = await import('./store')
  expect(hay(s)).toEqual([true, false])
  red = 'ok'
  await s.refrescar()
  expect(parches).toEqual([['a', { hay: true, grupo: 'verdura' }]])
  expect(JSON.parse(mem['vianda.pendientes'])).toEqual({})
  expect(hay(s)).toEqual([true, false])
})

it('un cambio mientras se manda otro del mismo producto no se pierde', async () => {
  const s = await import('./store')
  await s.refrescar()
  alParchar = () => {
    alParchar = undefined
    void s.cambiarProducto('a', { hay: false })
  }
  await s.cambiarProducto('a', { hay: true })
  expect(parches.at(-1)).toEqual(['a', { hay: false }])
  expect(servidor[0].hay).toBe(false)
  expect(hay(s)).toEqual([false, false])
})

it('un 404 descarta el cambio; un 500 o un 401 lo conservan', async () => {
  const s = await import('./store')
  await s.refrescar()
  red = 500
  await expect(s.cambiarProducto('a', { hay: true })).rejects.toThrow('no')
  expect(JSON.parse(mem['vianda.pendientes'])).toEqual({ a: { hay: true } })
  red = 401
  await expect(s.refrescar()).rejects.toThrow('no')
  expect(mem['vianda.llave']).toBeUndefined()
  expect(JSON.parse(mem['vianda.pendientes'])).toEqual({ a: { hay: true } })
  red = 404
  await expect(s.refrescar()).rejects.toThrow()
  expect(JSON.parse(mem['vianda.pendientes'])).toEqual({})
})

it('anotar comida sin señal se ve al instante, sobrevive a cerrar la app y se manda en orden', async () => {
  const comida = (id: string) => ({ id, fecha: '2026-12-30', tipo: 'comida' as const, nombre: 'x', kcal: 1, ml: null, fuente: 'mano' as const, cocine: null, creadaEn: '2026-12-30T00:00:00Z' })
  let s = await import('./store')
  await s.refrescar()
  red = 'sin-senal'
  await s.anotar(comida('c1'), comida('c2'))
  await s.anotar(comida('c3'))
  await s.borrarComida('c2')
  expect(s.getEstado().datos!.comidas.map((c) => c.id)).toEqual(['c1', 'c3'])
  expect(s.getEstado().sinSenal).toBe(true)

  vi.resetModules()
  s = await import('./store')
  expect(s.getEstado().datos!.comidas.map((c) => c.id)).toEqual(['c1', 'c3'])
  red = 'ok'
  await s.refrescar()
  expect(diario).toEqual(['PUT c1', 'PUT c3', 'DELETE c2'])
  expect(JSON.parse(mem['vianda.diario'])).toEqual([])
  red = 400
  await expect(s.refrescar()).rejects.toThrow()
  await s.anotar(comida('c4')) // el servidor no lo quiere: no se queda atorado
  expect(JSON.parse(mem['vianda.diario'])).toEqual([])
})
