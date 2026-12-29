import type { Grupo, Producto } from './types'

export const GRUPOS: { key: Grupo; label: string }[] = [
  { key: 'proteina', label: 'Proteína' },
  { key: 'verdura', label: 'Verdura y fruta' },
  { key: 'energia', label: 'Energía' },
  { key: 'extra', label: 'Extras' },
  { key: 'ocasional', label: 'De vez en cuando' },
  { key: 'hogar', label: 'Hogar' },
]

// Con menos variedad que esto las recetas empiezan a repetirse.
const MINIMOS: { grupo: Grupo; min: number; aviso: string }[] = [
  { grupo: 'verdura', min: 5, aviso: 'Hay poca verdura y fruta: jitomate, cebolla, pepino o limón ayudan mucho.' },
  { grupo: 'proteina', min: 2, aviso: 'Hay poca proteína: huevo, pollo, atún o frijoles.' },
  { grupo: 'energia', min: 1, aviso: 'No hay arroz, tortillas ni pan para completar el plato.' },
]

/** Qué conviene agregar al mandado. */
export const avisos = (productos: Producto[]) =>
  MINIMOS.filter((m) => productos.filter((p) => p.hay && p.grupo === m.grupo).length < m.min).map((m) => m.aviso)

/** 0.5 → "medio puño", 1 → "1 puño", 1.5 → "1 puño y medio", 2 → "2 puños". */
export function medida(n: number, unidad: 'palma' | 'puño') {
  const medio = unidad === 'palma' ? 'media' : 'medio'
  const entero = Math.floor(n)
  if (!entero) return `${medio} ${unidad}`
  return `${entero} ${unidad}${entero > 1 ? 's' : ''}${n % 1 ? ` y ${medio}` : ''}`
}
