import { porciones, type Perfil } from '../src/porciones'
import { adivinarGrupo, normalizar, type Producto } from '../src/productos'
import { leerReceta, motivoRechazo, type Receta } from '../src/recetas'

const P = (nombre: string, grupo: Producto['grupo'], hay = true): Producto => ({ id: nombre, nombre, grupo, hay })
const despensa = [
  P('Huevo', 'proteina'), P('Pechuga de pollo', 'proteina'), P('Lechuga', 'verdura'), P('Plátano', 'verdura'), P('Bolillo', 'energia'),
  P('Crema cacahuate', 'extra'), P('Jamón', 'ocasional'), P('Maruchan', 'ocasional'), P('Jabón zote', 'hogar'),
  P('Crema', 'extra', false), P('Salsa verde', 'extra', false),
]
const receta = (productos: string[], extra: Partial<Receta> = {}): Receta => ({
  nombre: 'Plato', minutos: 15, aparato: 'horno', faltan: [], pasos: ['Hornea a 180 °C por 5 min.'],
  ingredientes: productos.map((producto) => ({ producto, cantidad: '1' })), ...extra,
})
const faltan = (...productos: string[]) => productos.map((producto) => ({ producto, cantidad: '1' }))
const motivo = (productos: string[], extra?: Partial<Receta>) => motivoRechazo(receta(productos, extra), despensa)

describe('reglas de una receta', () => {
  it('acepta proteína + verdura con lo que hay, aunque la IA escriba sin acento o con "de"', () => {
    expect(motivo(['Huevo', 'Lechuga', 'Bolillo'])).toBeNull()
    expect(motivo(['Huevo', 'platano', 'Crema de cacahuate'], { pasos: ['Cocina el huevo batido en el microondas 2 min.', 'Unta la crema de cacahuate.'] })).toBeNull()
  })
  it.each([
    [['Huevo', 'Lechuga', 'Salsa verde'], {}, /no hay: Salsa verde/],
    [['Huevo', 'Lechuga', 'Caviar'], {}, /no hay: Caviar/],
    [['Huevo', 'Lechuga', 'Jabón zote'], {}, /no hay: Jabón/],
    [['Bolillo', 'Lechuga'], {}, /sin proteína/],
    [['Huevo', 'Bolillo'], {}, /sin verdura/],
    [['Huevo', 'Lechuga', 'Jamón', 'Maruchan'], {}, /de vez en cuando/],
    [['Huevo', 'Lechuga'], { faltan: faltan('Bolillo') }, /ya hay/],
    [['Huevo', 'Lechuga'], { pasos: ['Fríe en un sartén.'] }, /aparato/],
    [['Huevo', 'Lechuga'], { pasos: ['Sirve con crema y listo.'] }, /menciona algo que no hay: Crema/],
  ] as [string[], Partial<Receta>, RegExp][])('rechaza %j %j', (productos, extra, esperado) => {
    expect(motivo(productos, extra)).toMatch(esperado)
  })
  it('lo que pide comprar cuenta como verdura; "cebolla" no se confunde con "olla"', () => {
    expect(motivo(['Huevo', 'Bolillo'], { faltan: faltan('Cebolla'), pasos: ['Cocina el huevo batido en el microondas 2 min.', 'Pica la cebolla.'] })).toBeNull()
  })
  it('la receta real de Groq con pollo crudo al microondas se rechaza', () => {
    const pasos = [
      'Coloca el agua y el sobre de Maruchan en un recipiente apto para microondas.',
      'Añade los cubitos de pechuga y la lata de verduras.',
      'Cocina 3 min a 100 °C, revuelve y cocina 2 min más hasta que el pollo esté cocido.',
    ]
    expect(motivo(['Maruchan', 'Pechuga de pollo', 'Lechuga'], { aparato: 'microondas', pasos })).toMatch(/mal cocida/)
  })
  it.each([
    [['Hornea las tiras de pollo a 190 °C por 12-15 min.'], true],
    [['Corta la pechuga en tiras finas.', 'Hornea el pollo a 190 °C, 12 min, volteando a los 6 min.'], true],
    [['Hornea la pechuga entera a 190 °C por 25 min.'], true],
    [['Precalienta el horno a 190 °C.', 'Unta la pechuga con aceite y sal, hornea 12\u201115 min volteando a la mitad; corta en tiras.'], false], // real: entera
    [['Corta la lechuga en tiras.', 'Hornea el pollo a 190 °C por 12 min.'], false],
    [['Precalienta el horno a 190 °C.', 'Pon las tiras de pechuga en la bandeja y hornea 12\u201115 min, volteando.'], true], // la otra receta real
    [['Hornea los cubos de pollo a 190 °C, 12 minutos.'], true],
    [['Hornea las tiras de pollo a 190 °C por 8-12 min.'], false],
    [['Hornea las tiras de pollo a 190 °C.'], false],
    [['Hornea las tiras de pollo a 150 °C por 20 min.'], false],
    // la temperatura tiene que ser la de la carne
    [['Hornea las tiras de pollo a 150 °C por 20 min.', 'Tuesta el pan a 180 °C por 3 min.'], false],
    [['Precalienta el horno a 190 °C.', 'Hornea las tiras de pollo a 150 °C por 20 min.'], false],
    [['Precalienta el horno a 150 °C.', 'Hornea las tiras de pollo 20 min.', 'Tuesta el pan a 200 °C.'], false],
    [['Hornea las tiras de pollo a 150-180 °C por 20 min.'], false],
    [['Hornea las tiras de pollo a 90 °C por 20 min.', 'Tuesta el pan a 200 °C.'], false],
    [['Corta la pechuga en tiras.', 'Hornea las tiras a 150 °C por 15 min.', 'Tuesta el pan a 200 °C.'], false],
    [['Precalienta la freidora a 200 °C.', 'Hornea las tiras de pollo 12 min.'], true],
    [['Hornea las tiras de pollo a 180-200 °C por 12 min.', 'Tuesta el pan a 160 °C.'], true],
    // "las tiras", si antes se dijo que son del pollo
    [['Corta la pechuga en tiras.', 'Hornea las tiras a 190°C por 12\u201115 min, volteando a la mitad.'], true], // real
    [['Corta la pechuga en tiras, úntalas con aceite y sal.', 'Precalienta el horno a 190°C y hornea las tiras 12\u201115 minutos.'], true], // real
    [['Corta la pechuga de pollo en cubos de 2 cm y mézclalos con sal.', 'Hornea los cubos en la freidora a 190 °C por 12 min.'], true],
    [['Corta la pechuga en tiras.', 'Hornea las tiras a 190 °C por 8-12 min.'], false],
    [['Corta la pechuga en tiras.', 'Hornea las tiras a 150 °C por 15 min.'], false],
    [['Corta la pechuga en tiras.', 'Hornea las tiras a 190 °C por 5 min y el bolillo 15 min.'], false],
    [['Corta la pechuga en tiras.', 'Hornea los cubos a 190 °C por 15 min.'], false],
    [['Corta la pechuga en tiras.', 'Hornea las tiras de tortilla a 190 °C por 15 min.'], false],
    [['Corta la pechuga en tiras.', 'Corta la zanahoria en tiras.', 'Hornea las tiras a 190 °C por 15 min.'], false],
    [['Corta la pechuga en tiras y la papa en cubos.', 'Hornea los cubos a 190 °C por 15 min.'], false],
    [['Mezcla el pollo con papas en cubos.', 'Hornea los cubos a 190 °C por 15 min.'], false],
    [['Corta la pechuga en tiras.', 'Saca las tiras de papa.', 'Hornea las tiras a 190 °C por 15 min.'], false],
    [['Hornea las tiras a 190 °C por 15 min.', 'Corta la pechuga en tiras.'], false],
    [['Corta la pechuga en tiras.', 'Cocina las tiras en el microondas 15 min a 190 °C.'], false],
    [['Cocina el pollo en el microondas 15 min.', 'Hornea el bolillo a 180 °C por 15 min.'], false],
  ] as [string[], boolean][])('pollo: %j → %j', (pasos, vale) => {
    const m = motivo(['Pechuga de pollo', 'Lechuga'], { pasos })
    if (vale) expect(m).toBeNull()
    else expect(m).toMatch(/mal cocida/)
  })
  it('con pollo y pescado en tiras, "las tiras" no basta para ninguno', () => {
    const pasos = ['Corta la pechuga en tiras.', 'Corta el pescado en tiras.', 'Hornea las tiras a 190 °C por 15 min.']
    expect(motivo(['Pechuga de pollo', 'Lechuga'], { faltan: faltan('Pescado'), pasos })).toMatch(/mal cocida/)
  })
  it('también cuida la carne que manda comprar; lo ya cocido no necesita horno', () => {
    const micro = { pasos: ['Calienta en el microondas 3 min.'] }
    expect(motivo(['Huevo', 'Lechuga'], { faltan: faltan('Camarones'), ...micro })).toMatch(/mal cocida/)
    expect(motivo(['Huevo', 'Lechuga'], { faltan: faltan('Camarones'), pasos: ['Cocina el huevo batido en el microondas 2 min.', 'Hornea los camarones a 190 °C por 8 min.'] })).toBeNull()
    expect(motivo(['Huevo', 'Lechuga'], { faltan: faltan('Pollo rostizado'), ...micro })).toBeNull()
  })
  it('la gelatina real de Groq con huevo revuelto y verduras se rechaza', () => {
    const casa = [P('gelatina', 'ocasional'), P('Huevo', 'proteina'), P('crutones', 'extra'), P('Lata verduras', 'verdura'), P('Plátano', 'verdura'), P('Leche', 'extra')]
    const con = (productos: string[], ...pasos: string[]) => motivoRechazo(receta(productos, { pasos }), casa)
    const huevo = 'Bate el huevo en un tazón y cocina en microondas 1 min, revuelve, y cocina 1 min más hasta que quede como revuelto suave.'
    expect(con(['gelatina', 'Huevo', 'crutones', 'Lata verduras'], 'Disuelve la gelatina.', 'Refrigera 4 horas.', huevo)).toMatch(/dulce con salado/)
    expect(con(['gelatina', 'Huevo', 'Plátano'], 'Disuelve la gelatina.', 'Refrigera 4 horas.', huevo)).toMatch(/dulce con salado/)
    // De postre sí, si le da tiempo de cuajar.
    expect(con(['gelatina', 'Plátano', 'Leche'], 'Disuelve la gelatina.', 'Refrigera al menos 4 horas.')).toBeNull()
    expect(con(['gelatina', 'Plátano'], 'Disuelve la gelatina.', 'Refrigera 10 min.')).toMatch(/cuajar/)
    expect(con(['gelatina', 'Plátano'], 'Disuelve la gelatina.', 'Refrigera 1 hora.')).toMatch(/cuajar/)
  })
  it('un pan o panqué se vale sin verdura, pero con el huevo cocido', () => {
    const casa = [P('harina de trigo', 'extra'), P('Huevo', 'proteina'), P('Leche', 'extra'), P('vainilla', 'extra'), P('Tortillas harina', 'energia'), P('Pechuga de pollo', 'proteina')]
    const con = (productos: string[], ...pasos: string[]) => motivoRechazo(receta(productos, { pasos }), casa)
    const masa = ['harina de trigo', 'Huevo', 'Leche', 'vainilla']
    expect(con(masa, 'Mezcla la harina, el huevo y la leche.', 'Hornea el panqué a 170 °C por 25 min.')).toBeNull()
    expect(con(masa, 'Mezcla todo con el huevo en una taza.', 'Cocina 90 seg en el microondas.')).toBeNull()
    expect(con(['harina de trigo', 'Leche'], 'Forma los bisquets.', 'Hornea a 180 °C por 15 min.')).toBeNull()
    expect(con(masa, 'Mezcla la harina, el huevo y la leche.', 'Refrigera la masa y sirve.')).toMatch(/huevo sin cocer/)
    // Lo demás sigue necesitando verdura.
    expect(con(['Tortillas harina', 'Huevo'], 'Cocina el huevo en el microondas 2 min.')).toMatch(/sin verdura/)
    expect(con(['harina de trigo', 'Pechuga de pollo'], 'Hornea las tiras de pollo a 190 °C por 15 min.')).toMatch(/sin verdura/)
  })
  it.each([
    [['Bate los huevos y cocínalos en el microondas 1 min, revuelve y 1 min más.'], true],
    [['Bate los huevos y viértelos sobre la zanahoria.', 'Cocina en el microondas 1 min, revuelve, luego 1 min más.'], true],
    [['Bate el huevo con el plátano.', 'Vierte en un molde.', 'Hornea a 180 °C por 15 min.'], true],
    [['Bate el huevo.', 'Cocina 90 seg en el microondas.'], true],
    [['Bate los huevos en una taza.', 'Cocina 1 min, revuelve, cocina 1 min más hasta que estén revueltos.'], true], // real
    [['Bate el huevo y agrégalo a la ensalada.'], false],
    [['Bate el huevo.', 'Calienta el arroz en el microondas 2 min.', 'Mezcla todo y sirve.'], false],
    [['Calienta el arroz en el microondas 2 min.', 'Agrega el huevo batido y sirve.'], false],
    [['Bate el huevo y cocina en el microondas 30-45 seg.'], false],
    [['En el microondas, bate el huevo 30-45 seg.', 'En la freidora a 180 °C por 5 min, saltea la cebolla.', 'Añade el pollo horneado y el huevo revuelto; mezcla 2 min más.'], false], // real
  ] as [string[], boolean][])('huevo: %j → %j', (pasos, vale) => {
    const m = motivo(['Huevo', 'Lechuga'], { pasos })
    if (vale) expect(m).toBeNull()
    else expect(m).toMatch(/huevo sin cocer/)
  })
  it('con varias compras, cada una cuenta para las reglas', () => {
    expect(motivo(['Bolillo'], { faltan: faltan('Queso panela', 'Jitomate') })).toBeNull()
    expect(motivo(['Huevo', 'Lechuga', 'Jamón'], { faltan: faltan('Chorizo') })).toMatch(/de vez en cuando/)
    expect(motivo(['Huevo', 'Lechuga'], { faltan: faltan('Servilletas') })).toMatch(/no se come/)
    expect(motivo(['Huevo', 'Lechuga'], { faltan: faltan('Crema ácida'), pasos: ['Cocina el huevo batido en el microondas 2 min.', 'Agrega la crema.'] })).toBeNull()
  })
  it('una receta guardada con el formato viejo se sigue leyendo', () => {
    const { faltan: _, ...vieja } = receta(['Huevo'])
    expect(leerReceta({ ...vieja, comprar: null })).toEqual(receta(['Huevo']))
    expect(leerReceta({ ...vieja, comprar: 'Limón' })?.faltan).toEqual([{ producto: 'Limón', cantidad: 'lo necesario' }])
  })
  it('descarta formas rotas', () => {
    expect(leerReceta(receta(['Huevo']))).toEqual(receta(['Huevo']))
    for (const mala of [null, 'x', {}, receta([]), receta(['Huevo'], { faltan: faltan('a', 'b', 'c', 'd', 'e', 'f') }), receta(['Huevo'], { minutos: 0 }), receta(['Huevo'], { aparato: 'estufa' as never }), receta(['Huevo'], { pasos: [''] })])
      expect(leerReceta(mala)).toBeNull()
  })
})

it('propone el grupo de un producto nuevo', () => {
  expect(['Jitomate', 'Yogur natural', 'Avena', 'Salsa de tomate', 'Coca', 'Papel higiénico', 'Cosa rara'].map(adivinarGrupo)).toEqual([
    'verdura', 'proteina', 'energia', 'extra', 'ocasional', 'hogar', 'extra',
  ])
  expect(normalizar('  Crema de  Cacahuate ')).toBe('crema cacahuate')
})

describe('porciones', () => {
  const base: Perfil = { peso: 75, altura: 175, edad: 30, actividad: 'media', objetivo: 'mejor' }
  it('sin perfil, una palma y un puño', () => expect(porciones(null)).toEqual({ palmas: 1, punos: 1 }))
  it('75 kg: 90 g de proteína al día = 1 palma por comida', () => {
    // basal 750+1093.75-150-78 = 1615.75; ×1.6 = 2585; 30 % / 4 / 3 / 45 = 1.44 → 1.5
    expect(porciones(base)).toEqual({ palmas: 1, punos: 1.5 })
  })
  it('músculo sube proteína; bajar recorta energía pero no proteína', () => {
    expect(porciones({ ...base, objetivo: 'musculo' })).toEqual({ palmas: 1.5, punos: 1.5 })
    expect(porciones({ ...base, objetivo: 'bajar' })).toEqual({ palmas: 1.5, punos: 1 })
  })
  it('con peso muy bajo ignora "bajar"', () => {
    const flaco = { ...base, peso: 50 }
    expect(porciones({ ...flaco, objetivo: 'bajar' })).toEqual(porciones(flaco))
  })
  it('siempre dentro de topes razonables', () => {
    for (const peso of [35, 300]) for (const altura of [130, 220]) for (const objetivo of ['bajar', 'musculo'] as const) {
      const r = porciones({ ...base, peso, altura, objetivo })
      expect(r.palmas).toBeGreaterThanOrEqual(1)
      expect(r.palmas).toBeLessThanOrEqual(2)
      expect(r.punos).toBeGreaterThanOrEqual(0.5)
      expect(r.punos).toBeLessThanOrEqual(2.5)
    }
  })
})
