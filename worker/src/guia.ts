// Cuánto gasta el cuerpo en el día y una guía de cuánto comer. Es una estimación para adultos
// sanos: se redondea, y nunca baja de lo que el cuerpo ocupa en reposo.
import { hoyEn, sumarDias } from './comidas'
import type { Env } from './env'
import { basal, objetivoDe, type Perfil } from './porciones'

export interface Guia {
  /** Alrededor de cuánto comer al día. */
  kcal: number
  /** De dónde salió: los pasos y ejercicio de los últimos días en Vital, o la actividad que dijo en Mi plato. */
  base: 'vital' | 'perfil'
}

const MINIMO = 1500
const ESPERA = 1500 // ms: la app no espera a Vital más que esto

/** Lo que gasta sin contar pasos ni ejercicio: reposo, digestión y estar en casa o sentado. */
export const reposo = (p: Perfil) => Math.round(basal(p) * 1.2)

export function guiaDe(p: Perfil, movimiento: number | null): Guia {
  const gasto = movimiento === null ? basal(p) * { poca: 1.4, media: 1.6, mucha: 1.8 }[p.actividad] : reposo(p) + movimiento
  const pedido = gasto * { mejor: 1, bajar: 0.85, musculo: 1.1 }[objetivoDe(p)]
  // Un recorte nunca deja menos que el reposo ni que 1,500; a quien gasta menos que eso no se le sube.
  const kcal = Math.max(pedido, Math.min(gasto, Math.max(basal(p), MINIMO)))
  return { kcal: Math.round(kcal / 50) * 50, base: movimiento === null ? 'perfil' : 'vital' }
}

/** Promedio diario de pasos y ejercicio de los 7 días antes de hoy; null si hay menos de 3 con pasos o Vital no contesta. */
async function movimientoReciente(env: Env, p: Perfil): Promise<number | null> {
  if (!env.VITAL) return null
  const hoy = hoyEn()
  let reloj: ReturnType<typeof setTimeout> | undefined
  try {
    const dias = await Promise.race([
      env.VITAL.movimiento(sumarDias(hoy, -7), sumarDias(hoy, -1), { peso: p.peso, altura: p.altura }),
      new Promise<null>((listo) => (reloj = setTimeout(() => listo(null), ESPERA))),
    ])
    const conPasos = (dias ?? []).filter((d) => d.pasos !== null)
    return conPasos.length < 3 ? null : conPasos.reduce((s, d) => s + d.kcalPasos + d.kcalEjercicio, 0) / conPasos.length
  } catch (e) {
    console.error('guía: Vital no contestó', String(e).slice(0, 100))
    return null
  } finally {
    clearTimeout(reloj)
  }
}

export const guia = async (env: Env, p: Perfil | null): Promise<Guia | null> => (p ? guiaDe(p, await movimientoReciente(env, p)) : null)
