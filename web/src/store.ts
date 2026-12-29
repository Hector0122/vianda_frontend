// Todo en memoria, con copia en localStorage para ver la lista y las recetas sin
// internet. Marcar productos funciona sin señal (en el súper): cada cambio entra a
// `pendientes` y se manda en cuanto se puede. Lo demás sí necesita red.
import { useSyncExternalStore } from 'react'
import * as api from './api'
import { ApiError, NetworkError } from './api'
import { leerLlave } from './llave'
import type { Cambio, Perfil, Receta, Todo } from './types'

const DATOS = 'vianda.datos.2' // cambia cuando cambia la forma de Todo
const PENDIENTES = 'vianda.pendientes'

const leer = <T,>(clave: string, siNo: T): T => {
  try {
    const raw = localStorage.getItem(clave)
    return raw ? (JSON.parse(raw) as T) : siNo
  } catch {
    return siNo
  }
}
const escribir = (clave: string, valor: unknown) => {
  try {
    localStorage.setItem(clave, JSON.stringify(valor))
  } catch {
    /* sin espacio o modo privado: sigue en memoria */
  }
}

const pendientes: Record<string, Cambio> = leer(PENDIENTES, {})
let estado: { datos: Todo | null; sinSenal: boolean } = { datos: leer(DATOS, null), sinSenal: false }
let version = 0 // sube con cada cambio local: una bajada que empezó antes ya no sirve

const oyentes = new Set<() => void>()
function set(cambio: Partial<typeof estado>) {
  estado = { ...estado, ...cambio }
  if (cambio.datos) escribir(DATOS, cambio.datos)
  oyentes.forEach((f) => f())
}
const setDatos = (f: (d: Todo) => Partial<Todo>) => {
  version++
  if (estado.datos) set({ datos: { ...estado.datos, ...f(estado.datos) } })
}

export const getEstado = () => estado
export const useEstado = () =>
  useSyncExternalStore((f) => {
    oyentes.add(f)
    return () => oyentes.delete(f)
  }, getEstado)

async function mandarPendientes() {
  for (let id; (id = Object.keys(pendientes)[0]); ) {
    const cambio = pendientes[id]
    try {
      await api.cambiarProducto(id, cambio)
    } catch (e) {
      // Solo se descarta lo que nunca va a pasar (producto borrado, dato inválido).
      if (!(e instanceof ApiError && (e.status === 400 || e.status === 404))) throw e
      console.warn('[pendientes] descartado:', id, e.message)
    }
    // Si cambió mientras se mandaba, se queda y la siguiente vuelta lo manda.
    if (pendientes[id] === cambio) delete pendientes[id]
    escribir(PENDIENTES, pendientes)
  }
}

let enCurso: Promise<void> | null = null
const enviar = () => (enCurso ??= mandarPendientes().finally(() => (enCurso = null)))

/** Manda lo pendiente y baja todo (la verdad está en D1). Sin señal no lanza: se queda la copia. */
export async function refrescar() {
  try {
    let datos: Todo
    let v: number
    do {
      await enviar()
      v = version
      datos = await api.todo()
    } while (v !== version)
    set({ datos, sinSenal: false })
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e
    set({ sinSenal: true })
  }
}

export async function cambiarProducto(id: string, cambio: Cambio) {
  pendientes[id] = { ...pendientes[id], ...cambio }
  escribir(PENDIENTES, pendientes)
  setDatos((d) => ({ productos: d.productos.map((p) => (p.id === id ? { ...p, ...cambio } : p)) }))
  try {
    await enviar()
    set({ sinSenal: false })
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e
    set({ sinSenal: true })
  }
}

export async function agregarProducto(nombre: string) {
  await enviar() // si ya existía, un cambio viejo no debe pisar el "falta"
  const nuevo = await api.agregarProducto(nombre)
  setDatos((d) => ({ productos: [...d.productos.filter((p) => p.id !== nuevo.id), nuevo].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) }))
  return nuevo
}

export async function borrarProducto(id: string) {
  await api.borrarProducto(id)
  setDatos((d) => ({ productos: d.productos.filter((p) => p.id !== id) }))
}

export async function guardarPerfil(perfil: Perfil) {
  const guardado = await api.guardarPerfil(perfil)
  setDatos(() => guardado)
}

export async function guardarReceta(receta: Receta) {
  const guardada = await api.guardarReceta(receta)
  setDatos((d) => ({ recetas: [guardada, ...d.recetas] }))
}

export async function borrarReceta(id: string) {
  await api.borrarReceta(id)
  setDatos((d) => ({ recetas: d.recetas.filter((r) => r.id !== id) }))
}

// Al volver a la app o a la señal, trae lo que se cambió en otro dispositivo.
if (typeof window !== 'undefined') {
  const alVolver = () => {
    if (leerLlave() && document.visibilityState === 'visible') void refrescar().catch(() => {})
  }
  window.addEventListener('online', alVolver)
  window.addEventListener('focus', alVolver)
  document.addEventListener('visibilitychange', alVolver)
}
