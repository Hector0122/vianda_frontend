// Llamadas al Worker (mismo origen, /api). Solo la llave personal.
import { guardarLlave, leerLlave } from './llave'
import type { Cambio, Comida, Estimado, Guia, Marca, Modo, Perfil, Porciones, Producto, Receta, RecetaGuardada, Todo } from './types'

/** No llegó al servidor (sin señal): tiene sentido reintentar después. */
export class NetworkError extends Error {}
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${leerLlave() ?? ''}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new NetworkError('Sin conexión')
  }
  // Llave cambiada o borrada en el Worker: se vuelve a pedir.
  if (res.status === 401) guardarLlave(null)
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as { error?: string } | null
    throw new ApiError(res.status, error?.error ?? `Error ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const todo = () => request<Todo>('GET', '/todo')
export const agregarProducto = (nombre: string) => request<Producto>('POST', '/productos', { nombre })
export const cambiarProducto = (id: string, cambio: Cambio) => request('PATCH', `/productos/${id}`, cambio)
export const borrarProducto = (id: string) => request('DELETE', `/productos/${id}`)
export const guardarPerfil = (perfil: Perfil) => request<{ perfil: Perfil; porciones: Porciones; guia: Guia | null }>('PUT', '/perfil', perfil)
export const cocinar = (modo: Modo, antojo: string) => request<{ recetas: Receta[] }>('POST', '/cocinar', { modo, antojo })
export const guardarReceta = (receta: Receta) => request<RecetaGuardada>('POST', '/recetas', receta)
export const borrarReceta = (id: string) => request('DELETE', `/recetas/${id}`)
export const anotar = ({ id, ...comida }: Comida) => request('PUT', `/comidas/${id}`, comida)
export const borrarComida = (id: string) => request('DELETE', `/comidas/${id}`)
export const producto = (codigo: string) => request<Marca>('GET', `/producto/${codigo}`)
/** Lo que se sabe de un producto: por 100 g o ml, a cuál de la tabla se parece, o lo de uno. */
export type Completa = { kcal100: number; unidad: 'g' | 'ml'; envase: number | null } | { alimento: string } | { kcal: number }
export const guardarProducto = (codigo: string, nombre: string, trae: Completa) => request<Marca>('PUT', `/producto/${codigo}`, { nombre, ...trae })
export const marcas = (q: string) => request<{ productos: Marca[] }>('GET', `/marcas?q=${encodeURIComponent(q)}`)
export const estimar = (texto: string) => request<Estimado>('POST', '/estimar', { texto })

const fotos = new Map<string, Promise<string>>()
/** URL local de la foto del platillo. El navegador la conserva, también sin señal. */
export function foto(platillo: string): Promise<string> {
  let url = fotos.get(platillo)
  if (!url) {
    // Un <img> no puede mandar la llave.
    url = fetch(`/api/foto?platillo=${encodeURIComponent(platillo)}`, { headers: { authorization: `Bearer ${leerLlave() ?? ''}` } }).then(async (r) => {
      if (!r.ok) throw new ApiError(r.status, 'No salió la foto')
      return URL.createObjectURL(await r.blob())
    })
    url.catch(() => fotos.delete(platillo)) // se intenta de nuevo la próxima vez que se vea
    fotos.set(platillo, url)
  }
  return url
}
