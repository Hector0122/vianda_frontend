import { alimento } from '../../worker/src/alimentos'
import { cantidad, frecuentes, leerCodigo, nombreDia, nueva, opcionesDe, opcionesDeMarca, resumen, sumarDias } from './diario'
import type { Comida, Marca } from './types'

const c = (cambios: Partial<Comida>): Comida => ({ ...nueva('2026-12-30', { nombre: 'x', kcal: 100, fuente: 'tabla' }), ...cambios })

it('ofrece primero la medida más natural, y siempre el peso', () => {
  const medidas = (id: string) => opcionesDe(alimento(id)!).map((o) => o.medida)
  expect(medidas('refresco')[0]).toBe('lata')
  expect(medidas('refresco').at(-1)).toBe('ml')
  expect(medidas('pechuga')[0]).toBe('palma')
  expect(medidas('huevo')).toEqual(['pieza', 'g'])
  expect(Math.round(opcionesDe(alimento('refresco')!)[0].kcal)).toBe(146)
})

it('una marca se mide por porción, envase o peso; la que dio de alta, por pieza', () => {
  const m: Marca = { codigo: '1', nombre: 'Doritos', marca: null, kcal100: 500, kcalUna: null, unidad: 'g', porcion: 30, envase: 62 }
  expect(opcionesDeMarca(m).map((o) => [o.medida, o.kcal])).toEqual([['porción', 150], ['envase', 310], ['g', 5]])
  expect(opcionesDeMarca({ ...m, porcion: 62 }).map((o) => o.medida)).toEqual(['envase', 'g'])
  // La Valentina: 30 kcal por 100 ml, 250 ml.
  expect(opcionesDeMarca({ ...m, kcal100: 30, unidad: 'ml', porcion: null, envase: 250 }).map((o) => [o.medida, o.kcal])).toEqual([['envase', 75], ['cucharada', 4.5], ['ml', 0.3]])
  expect(opcionesDeMarca({ ...m, kcal100: null, kcalUna: 200 })).toEqual([{ medida: 'pieza', kcal: 200 }])
})

it('dice las cantidades como se dicen', () => {
  expect([[0.5, 'lata'], [1, 'lata'], [1.5, 'taza'], [2, 'porción'], [0.25, 'pieza'], [200, 'ml']].map(([n, m]) => cantidad(n as number, m as string))).toEqual(['½ lata', '1 lata', '1½ tazas', '2 porciones', '¼ pieza', '200 ml'])
})

it('el agua suma aparte de las calorías, y cada día es suyo', () => {
  const r = resumen([c({}), c({ kcal: 50 }), c({ tipo: 'agua', kcal: 0, ml: 250 }), c({ fecha: '2026-12-29' })], '2026-12-30')
  expect([r.kcal, r.agua, r.comio.length, r.aguas.length]).toEqual([150, 250, 2, 1])
})

it('lo frecuente va primero, sin agua ni recetas', () => {
  const lista = [c({ nombre: 'A' }), c({ nombre: 'B' }), c({ nombre: 'B' }), c({ tipo: 'agua', nombre: 'Agua' }), c({ fuente: 'receta', nombre: 'R' })]
  expect(frecuentes(lista).map((x) => x.nombre)).toEqual(['B', 'A'])
})

it('los días cruzan mes y año', () => {
  expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
  expect(sumarDias('2027-03-01', -1)).toBe('2027-02-28')
  expect(nombreDia('2026-12-30', '2026-12-30')).toBe('Hoy')
  expect(nombreDia('2026-12-29', '2026-12-30')).toBe('Ayer')
  expect(nombreDia('2026-12-28', '2026-12-30')).toMatch(/^Lunes/)
})

it('solo acepta códigos completos, con su dígito correcto', () => {
  expect(leerCodigo('7501055300075')).toBe('7501055300075')
  expect(leerCodigo('7501055300076')).toBeNull()
  expect(leerCodigo('750105530007')).toBeNull()
  expect(leerCodigo('049000028911')).toBe('0049000028911') // UPC-A: 12 números
  expect(leerCodigo('04963406', 'upc_e')).toBe('0049000006346') // lata de Coca-Cola de Estados Unidos
  expect(leerCodigo('hola')).toBeNull()
})
