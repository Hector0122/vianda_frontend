import { alimento, ALIMENTOS, parecidos, reconocer, sugerir } from '../src/alimentos'
import { caloriasDe } from '../src/calorias'
import { gramos } from '../src/cantidades'
import type { Receta } from '../src/recetas'

const g = (cantidad: string, id: string, crudo = false) => gramos(cantidad, alimento(id)!, { crudo })

describe('la tabla', () => {
  it('no repite ids y las kcal son posibles', () => {
    expect(new Set(ALIMENTOS.map((x) => x.id)).size).toBe(ALIMENTOS.length)
    for (const x of ALIMENTOS) {
      expect(x.kcal, x.id).toBeGreaterThanOrEqual(0)
      expect(x.kcal, x.id).toBeLessThanOrEqual(902) // la grasa pura
      for (const [m, peso] of Object.entries(x.g)) expect(peso, `${x.id} ${m}`).toBeGreaterThan(0)
    }
  })

  it('todos los alias están normalizados: si no, nunca se encuentran', () => {
    for (const x of ALIMENTOS) for (const n of x.alias) expect(reconocer(n), `${x.id}: ${n}`).not.toBeNull()
  })

  it('reconoce lo que hay en la despensa, y no confunde nombres parecidos', () => {
    const casos: Record<string, string> = {
      Huevo: 'huevo', 'Pechuga de pollo': 'pechuga', Atún: 'atun', Plátano: 'platano', 'Queso panela': 'queso-panela', 'Queso quesadillas': 'queso-fundir',
      'Crema cacahuate': 'crema-cacahuate', Jitomate: 'jitomate', 'zanahorias ralladas': 'zanahoria',
    }
    for (const [nombre, id] of Object.entries(casos)) expect(reconocer(nombre)?.id, nombre).toBe(id)
    expect(reconocer('Queso crema')?.id).not.toBe('crema')
    expect(reconocer('Sobrecitos sabor')).toBeNull()
  })

  it('la lista inicial de la despensa se reconoce casi completa', () => {
    const lista = 'Huevo|Pechuga de pollo|Atún|Frijoles|Queso panela|Lechuga|Lata verduras|Manzana|Plátano|Arroz precocido|Tortillas harina|Bolillo|Pan Bimbo|Papas|Leche|Queso quesadillas|Crema cacahuate|Mayonesa|Salsa Valentina|Aceite|Sal|Café|Agua|Crema|Salsa verde|Jamón|Maruchan|Mermelada|Totopos|Salchicha'
    expect(lista.split('|').filter((n) => !reconocer(n))).toEqual([])
  })

  it('a qué se parece un producto por su nombre', () => {
    const ids = (n: string) => parecidos(n).map((x) => x.id)
    expect(ids('Sauce Valentina')).toEqual(['salsa-picante'])
    expect(ids('Salsa Valentina Etiqueta Negra')[0]).toBe('salsa-picante')
    expect(ids('Leche Deslactosada Light')[0]).toBe('leche-light')
    expect(ids('Xyz')).toEqual([])
  })

  it('sugiere mientras se escribe', () => {
    expect(sugerir('coca').length).toBeGreaterThan(0)
    expect(sugerir('taco').length).toBeGreaterThan(0)
    expect(sugerir('h')).toEqual([])
  })
})

describe('cantidades', () => {
  it('entiende medidas de casa', () => {
    expect(g('2 piezas', 'huevo')).toBe(100)
    expect(g('2', 'huevo')).toBe(100)
    expect(g('2-3 piezas', 'huevo')).toBe(125)
    const leche = alimento('leche')!.g.taza!
    for (const [c, n] of [['½ taza', 0.5], ['1/2 taza', 0.5], ['1 ½ tazas', 1.5], ['1½ tazas', 1.5], ['media taza', 0.5], ['1 taza y media', 1.5], ['una taza', 1], ['0.5 taza', 0.5], ['0,5 taza', 0.5], ['1 cucharada', 1 / 16], ['1 cdita', 1 / 48]] as const)
      expect(g(c, 'leche'), c).toBeCloseTo(leche * n, 1)
    expect(g('1 y media tazas', 'leche')).toBeCloseTo(leche * 1.5, 1)
    expect(g('250 ml', 'leche')).toBe(250)
    expect(g('1 kg', 'papa')).toBe(1000)
  })

  it('en una receta, los gramos de carne son crudos', () => {
    expect(g('200 g', 'pechuga', true)).toBe(150)
    expect(g('200 g', 'pechuga')).toBe(200)
    expect(g('2 palmas', 'pechuga', true)).toBe(200) // la palma ya es cocida
  })

  it('al gusto no cuenta, salvo lo que engorda de a poquito', () => {
    expect(g('al gusto', 'lechuga')).toBe(0)
    expect(g('una pizca', 'azucar')).toBeGreaterThan(0)
    expect(g('al gusto', 'aceite')).toBe(14)
    expect(g('lo necesario', 'limon')).toBe(0)
    expect(g('lo necesario', 'molida')).toBeNull()
  })

  it('lo que no se entiende no se adivina', () => {
    expect(g('1 molde', 'leche')).toBeNull()
    expect(g('bastante', 'huevo')).toBeNull()
  })
})

it('una receta suma lo que lleva y dice lo que no pudo contar', () => {
  const r: Receta = {
    nombre: 'X', minutos: 10, aparato: 'horno', pasos: ['x'],
    ingredientes: [{ producto: 'Huevo', cantidad: '2 piezas' }, { producto: 'Sobrecitos sabor', cantidad: '1 sobre' }],
    faltan: [{ producto: 'Aguacate', cantidad: '½ pieza' }],
  }
  const c = caloriasDe(r, new Map())
  expect(c.sinDato).toEqual(['Sobrecitos sabor'])
  expect(c.detalle.map((d) => d.producto)).toEqual(['Huevo', 'Aguacate'])
  expect(c.total % 10).toBe(0)
  expect(c.total).toBeGreaterThan(200)
  const ia = caloriasDe(r, new Map([['sobrecitos sabor|1 sobre', { alimento: 'azucar', gramos: 10 }]]))
  expect(ia.sinDato).toEqual([])
  expect(ia.total).toBeGreaterThan(c.total)
})

it('las recetas guardadas de verdad se cuentan completas, con sus cantidades como vienen', () => {
  const casos: [string, number, number, [string, string][]][] = [
    ['Ensalada de atún', 350, 500, [['Atún', '1 lata'], ['Huevo', '2 piezas'], ['Lechuga', 'medio plato'], ['Aceite', '1 cucharada'], ['Sal', 'al gusto'], ['Salsa Valentina', 'al gusto']]],
    ['Pollo al horno', 450, 600, [['Pechuga de pollo', '2 palmas'], ['Lata verduras', 'medio plato'], ['Aceite', '1 cucharada'], ['tajin', 'una pizca']]],
    ['Bowl de arroz', 300, 420, [['Arroz precocido', '1 puñado'], ['Aceite', '1 cucharada'], ['Lata verduras', '1/2 taza'], ['Filete de pescado', '1 pieza'], ['Limón', '1/2 pieza']]],
    ['Muffin de zanahoria', 320, 440, [['harina de trigo', '⅓ taza'], ['Huevo', '1'], ['zanahorias', '¼ taza, rallada'], ['queso monterrey', '2 cucharadas, rallado'], ['azucar', '1 cucharadita'], ['polvo para hornear', '½ cucharadita'], ['Aceite', '1 cucharadita']]],
    ['Pastel de avena', 270, 390, [['avena', '4 cucharadas'], ['harina de trigo', '2 cucharadas'], ['Huevo', '1'], ['Manzana', '½, picada en cubitos'], ['azucar', '1 cucharadita'], ['Leche', '2 cucharadas'], ['Aceite', '1 cucharadita']]],
    ['Panqué de plátano', 480, 640, [['harina de trigo', '½ taza'], ['Huevo', '1'], ['Plátano', '1 maduro, machacado'], ['azucar', '2 cucharadas'], ['Aceite', '1 cucharadita'], ['Leche', '2 cucharadas'], ['zanahorias', '1/2 plato']]],
  ]
  for (const [nombre, min, max, cosas] of casos) {
    const c = caloriasDe({ nombre, minutos: 10, aparato: 'horno', pasos: ['x'], faltan: [], ingredientes: cosas.map(([producto, cantidad]) => ({ producto, cantidad })) }, new Map())
    expect(c.sinDato, nombre).toEqual([])
    expect(c.total, nombre).toBeGreaterThanOrEqual(min)
    expect(c.total, nombre).toBeLessThanOrEqual(max)
  }
})

it('un taco y una quesadilla dan lo que suelen dar', () => {
  const kcal = (id: string) => (alimento(id)!.kcal * alimento(id)!.g.pieza!) / 100
  expect(kcal('taco')).toBeGreaterThan(140)
  expect(kcal('taco')).toBeLessThan(220)
  expect(kcal('quesadilla')).toBeGreaterThan(180)
  expect(kcal('quesadilla')).toBeLessThan(260)
})
