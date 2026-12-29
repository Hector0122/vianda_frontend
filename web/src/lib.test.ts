import { avisos, medida } from './lib'
import type { Grupo, Producto } from './types'

const p = (grupo: Grupo, n: number, hay = true): Producto[] => Array.from({ length: n }, (_, i) => ({ id: `${grupo}${i}${hay}`, nombre: 'x', grupo, hay }))

it('avisa solo de los grupos bajos, contando lo que hay en casa', () => {
  expect(avisos([...p('proteina', 2), ...p('verdura', 5), ...p('energia', 1)])).toEqual([])
  const r = avisos([...p('proteina', 2), ...p('verdura', 4), ...p('verdura', 9, false), ...p('energia', 1)])
  expect(r).toHaveLength(1)
  expect(r[0]).toContain('verdura')
})

it('escribe las porciones como se dicen', () => {
  expect([0.5, 1, 1.5, 2, 2.5].map((n) => medida(n, 'puño'))).toEqual(['medio puño', '1 puño', '1 puño y medio', '2 puños', '2 puños y medio'])
  expect(medida(1.5, 'palma')).toBe('1 palma y media')
})
