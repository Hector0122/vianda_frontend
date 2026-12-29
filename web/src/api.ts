// Llamadas al Worker (mismo origen, /api). Solo la llave personal.
import { guardarLlave, leerLlave } from './llave'
import type { Cambio, Modo, Perfil, Porciones, Producto, Receta, RecetaGuardada, Todo } from './types'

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
export const guardarPerfil = (perfil: Perfil) => request<{ perfil: Perfil; porciones: Porciones }>('PUT', '/perfil', perfil)
export const cocinar = (modo: Modo, antojo: string) => request<{ recetas: Receta[] }>('POST', '/cocinar', { modo, antojo })
export const guardarReceta = (receta: Receta) => request<RecetaGuardada>('POST', '/recetas', receta)
export const borrarReceta = (id: string) => request('DELETE', `/recetas/${id}`)
