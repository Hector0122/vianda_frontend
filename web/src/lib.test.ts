import { avisos, dibujo, medida, repartir } from './lib'
import type { Grupo, Producto } from './types'

const p = (grupo: Grupo, n: number, hay = true): Producto[] => Array.from({ length: n }, (_, i) => ({ id: `${grupo}${i}${hay}`, nombre: 'x', grupo, hay }))

it('avisa solo de los grupos bajos, contando lo que hay en casa', () => {
  expect(avisos([...p('proteina', 2), ...p('verdura', 5), ...p('energia', 1)])).toEqual([])
  const r = avisos([...p('proteina', 2), ...p('verdura', 4), ...p('verdura', 9, false), ...p('energia', 1)])
  expect(r).toHaveLength(1)
  expect(r[0]).toEqual({ texto: 'Te falta verdura y fruta', ideas: ['Jitomate', 'Cebolla', 'Limón'] })
  // No sugiere lo que ya está en la lista, aunque falte.
  const conJitomate = [{ id: 'j', nombre: 'jitomaté', grupo: 'verdura' as const, hay: false }]
  expect(avisos(conJitomate)[0].ideas).toEqual(['Cebolla', 'Limón', 'Pepino'])
})

it('escribe las porciones como se dicen', () => {
  expect([0.5, 1, 1.5, 2, 2.5].map((n) => medida(n, 'puño'))).toEqual(['medio puño', '1 puño', '1 puño y medio', '2 puños', '2 puños y medio'])
  expect(medida(1.5, 'palma')).toBe('1 palma y media')
})

it('dibuja cada producto, y si no lo conoce, su grupo', () => {
  expect(['Crema de cacahuate', 'Plátano', 'Aguacate', 'Salsa verde', 'Sal', 'Tortillas harina', 'Camarones'].map((n) => dibujo(n))).toEqual(['🥜', '🍌', '🥑', '🌶️', '🧂', '🫓', '🦐'])
  expect(dibujo('Pitahaya', 'verdura')).toBe('🥗')
})

it('reparte una receta según lo que hay hoy, no lo que había al guardarla', () => {
  const r = { nombre: 'x', minutos: 1, aparato: 'horno' as const, pasos: ['x'], ingredientes: [{ producto: 'Huevo', cantidad: '1' }], faltan: [{ producto: 'Limón', cantidad: '1' }], calorias: { total: 0, detalle: [], sinDato: [] } }
  const prod = (nombre: string, hay: boolean) => ({ id: nombre, nombre, grupo: 'extra' as const, hay })
  const nombres = (productos: Producto[]) => {
    const { tienes, faltan } = repartir(r, productos)
    return [tienes.map((i) => i.producto), faltan.map((i) => i.producto)]
  }
  expect(nombres([prod('Huevo', true)])).toEqual([['Huevo'], ['Limón']])
  expect(nombres([prod('Huevo', false), prod('limon', true)])).toEqual([['Limón'], ['Huevo']])
})
