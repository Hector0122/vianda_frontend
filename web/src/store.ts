// Todo en memoria, con copia en localStorage para ver la lista y las recetas sin
// internet. Marcar productos funciona sin señal (en el súper): cada cambio entra a
// `pendientes` y se manda en cuanto se puede. Anotar comida y agua, igual (`diario`).
// Lo demás sí necesita red.
import { useSyncExternalStore } from 'react'
import * as api from './api'
import { ApiError, NetworkError } from './api'
import { leerLlave } from './llave'
import type { Cambio, Comida, Perfil, Receta, Todo } from './types'

const DATOS = 'vianda.datos.3' // cambia cuando cambia la forma de Todo
const PENDIENTES = 'vianda.pendientes'
const DIARIO = 'vianda.diario'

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
/** Lo del diario que falta mandar, en orden. El servidor aguanta recibirlo dos veces. */
type Apunte = { anotar: Comida } | { borrar: string }
let diario: Apunte[] = leer(DIARIO, [])
const idDe = (a: Apunte) => ('anotar' in a ? a.anotar.id : a.borrar)
const setDiario = (nuevo: Apunte[]) => escribir(DIARIO, (diario = nuevo))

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

/** Solo se descarta lo que nunca va a pasar (producto borrado, dato inválido). */
async function mandar(que: string, envio: Promise<unknown>) {
  try {
    await envio
  } catch (e) {
    if (!(e instanceof ApiError && (e.status === 400 || e.status === 404))) throw e
    console.warn('[pendientes] descartado:', que, e.message)
  }
}

async function mandarPendientes() {
  for (;;) {
    const [id] = Object.keys(pendientes)
    if (id) {
      const cambio = pendientes[id]
      await mandar(id, api.cambiarProducto(id, cambio))
      // Si cambió mientras se mandaba, se queda y la siguiente vuelta lo manda.
      if (pendientes[id] === cambio) delete pendientes[id]
      escribir(PENDIENTES, pendientes)
      continue
    }
    const [apunte] = diario
    if (!apunte) return
    await mandar(idDe(apunte), 'anotar' in apunte ? api.anotar(apunte.anotar) : api.borrarComida(apunte.borrar))
    setDiario(diario.filter((a) => a !== apunte))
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
  await intentarEnviar()
}

/** Sin señal no lanza: se queda pendiente. */
async function intentarEnviar() {
  try {
    await enviar()
    set({ sinSenal: false })
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e
    set({ sinSenal: true })
  }
}

export async function anotar(...comidas: Comida[]) {
  setDiario([...diario, ...comidas.map((c) => ({ anotar: c }))])
  setDatos((d) => ({ comidas: [...d.comidas, ...comidas] }))
  await intentarEnviar()
}

export async function borrarComida(id: string) {
  // Aunque no se haya mandado se manda el borrado: pudo llegar y perderse la respuesta.
  setDiario([...diario.filter((a) => idDe(a) !== id), { borrar: id }])
  setDatos((d) => ({ comidas: d.comidas.filter((c) => c.id !== id) }))
  await intentarEnviar()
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
