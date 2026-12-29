// Marcar productos sin señal: se ve al instante, sobrevive a cerrar la app y se manda al volver.
import { afterEach, beforeEach, vi } from 'vitest'
import type { Producto } from './types'

let mem: Record<string, string>
let red: 'ok' | 'sin-senal' | number
let servidor: Producto[]
let parches: [string, unknown][]
let alParchar: (() => void) | undefined

beforeEach(() => {
  vi.resetModules()
  mem = { 'vianda.llave': 'k' }
  red = 'ok'
  servidor = ['a', 'b'].map((id) => ({ id, nombre: id, grupo: 'extra', hay: false }))
  parches = []
  alParchar = undefined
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
    return Response.json({ productos: servidor, perfil: null, porciones: { palmas: 1, punos: 1 }, recetas: [] })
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
