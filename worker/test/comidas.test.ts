import { afterEach, vi } from 'vitest'
import { hoyEn, sumarDias } from '../src/comidas'
import { guiaDe, reposo } from '../src/guia'
import { Dias } from '../src/index'
import type { Perfil } from '../src/porciones'
import type { Vital } from '../src/vital'
import { createHarness, mockGroq } from './fakes'

afterEach(() => vi.unstubAllGlobals())

const hoy = hoyEn()
const comida = { fecha: hoy, tipo: 'comida', nombre: 'Refresco', kcal: 146, fuente: 'tabla' }
const perfil: Perfil = { peso: 90, altura: 180, edad: 40, actividad: 'media', objetivo: 'bajar' }
const receta = { nombre: 'Omelet', minutos: 10, aparato: 'microondas', faltan: [], pasos: ['Cocina 2 min.'], ingredientes: [{ producto: 'Huevo', cantidad: '2 piezas' }] }

function vitalFalso(cambios: Partial<Vital> = {}) {
  return {
    dejar: vi.fn(async () => ({ ok: true })),
    quitar: vi.fn(async () => true),
    movimiento: vi.fn(async () => [] as Awaited<ReturnType<Vital['movimiento']>>),
    ...cambios,
  }
}

describe('el diario', () => {
  it('anotar dos veces lo mismo no lo repite; borrar dos veces tampoco falla', async () => {
    const h = createHarness()
    for (let i = 0; i < 2; i++) expect((await h.call('PUT', '/comidas/abcd-1234', comida)).status).toBe(200)
    await h.call('PUT', '/comidas/agua-0001', { fecha: hoy, tipo: 'agua', ml: 250 })
    const { comidas } = (await h.call('GET', '/todo')).body
    expect(comidas).toHaveLength(2)
    expect(comidas[0]).toMatchObject({ id: 'abcd-1234', nombre: 'Refresco', kcal: 146, ml: null, cocine: null })
    expect(comidas[1]).toMatchObject({ tipo: 'agua', kcal: 0, ml: 250 })
    for (let i = 0; i < 2; i++) expect((await h.call('DELETE', '/comidas/abcd-1234')).status).toBe(200)
    expect((await h.call('GET', '/todo')).body.comidas).toHaveLength(1)
  })

  it('no deja entrar datos imposibles', async () => {
    const h = createHarness()
    const malos = [{ fecha: '2026-02-31' }, { fecha: 'ayer' }, { fecha: sumarDias(hoy, 3) }, { kcal: -1 }, { kcal: 5001 }, { kcal: '100' }, { nombre: ' ' }, { nombre: 'x'.repeat(121) }, { fuente: 'x' }, { tipo: 'x' }, { tipo: 'agua', ml: 0 }, { tipo: 'agua', ml: 9000 }]
    for (const m of malos) expect((await h.call('PUT', '/comidas/abcd-1234', { ...comida, ...m })).status, JSON.stringify(m)).toBe(400)
    expect((await h.call('GET', '/todo')).body.comidas).toEqual([])
  })

  it('Vital lee un renglón por día, con el cuerpo de Mi plato', async () => {
    const h = createHarness()
    const ayer = sumarDias(hoy, -1)
    await h.call('PUT', '/comidas/aaaaaaa1', { ...comida, fecha: ayer })
    await h.call('PUT', '/comidas/aaaaaaa2', comida)
    await h.call('PUT', '/comidas/aaaaaaa3', { ...comida, kcal: 500 })
    await h.call('PUT', '/comidas/aaaaaaa4', { fecha: hoy, tipo: 'agua', ml: 500 })
    const dias = new Dias({} as ExecutionContext, h.env)
    expect(await dias.dias(ayer, hoy)).toEqual({
      dias: [{ fecha: ayer, kcal: 146, agua: 0, cosas: 1 }, { fecha: hoy, kcal: 646, agua: 500, cosas: 2 }],
      cuerpo: null,
    })
    await h.call('PUT', '/perfil', perfil)
    expect((await dias.dias(hoy, hoy)).cuerpo).toEqual({ reposo: reposo(perfil), peso: 90, altura: 180 })
    await expect(dias.dias('x', hoy)).rejects.toThrow()
  })
})

describe('la hice', () => {
  const hecha = { ...comida, nombre: 'Omelet (la mitad)', kcal: 72, fuente: 'receta', cocine: 'Omelet' }

  it('se anota aquí y le llega a Vital, sin minutos inventados', async () => {
    const VITAL = vitalFalso()
    const h = createHarness({ VITAL })
    await h.call('PUT', '/comidas/hecha-01', hecha)
    expect(VITAL.dejar).toHaveBeenCalledExactlyOnceWith({ app: 'vianda', ref: 'hecha-01', actividad: 'cocinar', fecha: hoy, nota: 'Hice Omelet', titulo: 'Omelet' })
    await h.call('DELETE', '/comidas/hecha-01')
    expect(VITAL.quitar).toHaveBeenCalledExactlyOnceWith('vianda', 'hecha-01', { nota: 'Hice Omelet' })
  })

  it('comer algo o tomar agua no le llega a Vital como actividad', async () => {
    const VITAL = vitalFalso()
    const h = createHarness({ VITAL })
    await h.call('PUT', '/comidas/refresco1', comida)
    await h.call('PUT', '/comidas/agua-0001', { fecha: hoy, tipo: 'agua', ml: 250 })
    await h.call('DELETE', '/comidas/refresco1')
    expect(VITAL.dejar).not.toHaveBeenCalled()
    expect(VITAL.quitar).not.toHaveBeenCalled()
  })

  it('si Vital no contesta, se manda al volver a abrir', async () => {
    const dejar = vi.fn(async () => ({ ok: true })).mockRejectedValueOnce(new Error('caído'))
    const h = createHarness({ VITAL: vitalFalso({ dejar }) })
    expect((await h.call('PUT', '/comidas/hecha-01', hecha)).status).toBe(200)
    await h.call('GET', '/todo')
    await h.call('GET', '/todo')
    expect(dejar).toHaveBeenCalledTimes(2)
  })
})

describe('calorías de las recetas', () => {
  it('las guardadas y las nuevas las traen; lo que se guarda en la base no', async () => {
    const h = createHarness()
    const guardada = (await h.call('POST', '/recetas', { ...receta, calorias: { total: 1 } })).body
    expect(guardada.calorias).toMatchObject({ total: 140, sinDato: [] })
    expect((await h.call('GET', '/todo')).body.recetas[0].calorias).toEqual(guardada.calorias)
    expect(String((h.sqlite.prepare('SELECT datos FROM recetas').get() as any).datos)).not.toContain('calorias')
  })

  it('lo que la tabla no conoce se le pregunta una vez a la IA, y solo valen alimentos de la tabla', async () => {
    const h = createHarness()
    const rara = { ...receta, ingredientes: [...receta.ingredientes, { producto: 'Xoconostle', cantidad: '1 pieza' }, { producto: 'Cosa', cantidad: '1' }, { producto: 'Otra', cantidad: '1' }] }
    const spy = mockGroq({ cosas: [{ n: 0, alimento: 'nopal', gramos: 100 }, { n: 1, alimento: 'inventado', gramos: 50 }, { n: 2, alimento: 'aceite', gramos: 90000 }, { n: 9, alimento: 'aceite', gramos: 10 }] })
    const { calorias } = (await h.call('POST', '/recetas', rara)).body
    expect(calorias.detalle).toContainEqual({ producto: 'Xoconostle', kcal: 16 })
    expect(calorias.sinDato).toEqual(['Cosa', 'Otra'])
    await h.call('POST', '/recetas', rara)
    expect(spy).toHaveBeenCalledTimes(1)
    expect((await h.call('GET', '/todo')).body.recetas[0].calorias).toEqual(calorias)
  })

  it('si la IA falla, la receta sale igual y dice qué no contó', async () => {
    mockGroq(new Response('no', { status: 500 }))
    const r = await createHarness().call('POST', '/recetas', { ...receta, ingredientes: [...receta.ingredientes, { producto: 'Xoconostle', cantidad: '1' }] })
    expect(r.status).toBe(201)
    expect(r.body.calorias).toMatchObject({ total: 140, sinDato: ['Xoconostle'] })
  })
})

describe('estimar lo que cuenta', () => {
  it('las calorías salen de la tabla, no de la IA', async () => {
    mockGroq({ cosas: [{ nombre: '1 coca', alimento: 'refresco', gramos: 355, kcal: 9 }, { nombre: 'Algo raro', alimento: '', gramos: 100 }] })
    const { body } = await createHarness().call('POST', '/estimar', { texto: 'una coca y algo raro' })
    expect(body).toEqual({ cosas: [{ nombre: '1 coca', gramos: 355, kcal: 146, bebida: true }], sinDato: ['Algo raro'] })
  })
  it('si falla, lo dice', async () => {
    mockGroq({ nada: 1 }, new Response('no', { status: 500 }))
    const h = createHarness()
    expect((await h.call('POST', '/estimar', { texto: 'x' })).body).toEqual({ cosas: [], sinDato: [] })
    expect((await h.call('POST', '/estimar', { texto: 'x' })).status).toBe(502)
    expect((await h.call('POST', '/estimar', { texto: ' ' })).status).toBe(400)
  })
})

describe('productos con código', () => {
  const off = (p: object) => Response.json({ status: 1, product: { product_name: 'Coca-Cola', brands: 'Coca-Cola,Otra', quantity: '355 ml', product_quantity: 355, product_quantity_unit: 'ml', serving_quantity: '355', nutriments: { 'energy-kcal_100g': 42 }, ...p } })
  const red = (...r: Response[]) => {
    const spy = vi.fn(async (_url: string, _init?: RequestInit) => r.shift()!)
    vi.stubGlobal('fetch', spy)
    return spy
  }

  it('lo busca en Open Food Facts una vez, sin mandar nada de la persona', async () => {
    const spy = red(off({}))
    const h = createHarness()
    const { body } = await h.call('GET', '/producto/7501055300075')
    expect(body).toEqual({ codigo: '7501055300075', nombre: 'Coca-Cola', marca: 'Coca-Cola', kcal100: 42, kcalUna: null, unidad: 'ml', porcion: 355, envase: 355 })
    expect((await h.call('GET', '/producto/7501055300075')).body).toEqual(body)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][1]!.headers).toEqual({ 'user-agent': 'Vianda/1.0', accept: 'application/json' })
  })

  it('uno que está sin calorías (la Valentina de 250 ml) no se da por desconocido', async () => {
    // Lo que contesta Open Food Facts de verdad: sin `nutriments`.
    const valentina = () => Response.json({ code: '0097339025019', status: 1, product: { brands: '', code: '0097339025019', product_name: 'Sauce Valentina', product_quantity: '250', product_quantity_unit: 'ml', quantity: '250 ml' } })
    const spy = red(valentina(), off({ nutriments: { 'energy-kcal_100g': 9000 } }), valentina())
    const h = createHarness()
    expect((await h.call('GET', '/producto/0097339025019')).body).toMatchObject({ nombre: 'Sauce Valentina', marca: null, kcal100: null, kcalUna: null, unidad: 'ml', envase: 250 })
    expect((await h.call('GET', '/producto/7501055300075')).body.kcal100).toBeNull()
    // No se guarda así: se vuelve a preguntar.
    await h.call('GET', '/producto/0097339025019')
    expect(spy).toHaveBeenCalledTimes(3)
    // Al decir a qué se parece, ya no pregunta.
    expect((await h.call('PUT', '/producto/0097339025019', { nombre: 'Sauce Valentina', alimento: 'inventado' })).status).toBe(400)
    await h.call('PUT', '/producto/0097339025019', { nombre: 'Sauce Valentina', alimento: 'salsa-picante' })
    expect((await h.call('GET', '/producto/0097339025019')).body).toMatchObject({ alimento: 'salsa-picante', kcalUna: null })
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it('lo de la etiqueta se guarda por 100, para poder anotar otra cantidad la próxima vez', async () => {
    const spy = red()
    const h = createHarness()
    const etiqueta = { nombre: 'Salsa Valentina', kcal100: 30, unidad: 'ml', envase: 250 }
    const guardada = (await h.call('PUT', '/producto/0097339025019', etiqueta)).body
    expect(guardada).toMatchObject({ ...etiqueta, kcalUna: null, propia: true })
    expect((await h.call('GET', '/producto/0097339025019')).body).toEqual(guardada)
    expect(spy).not.toHaveBeenCalled()
    expect((await h.call('PUT', '/producto/0097339025019', { ...etiqueta, envase: null })).body.envase).toBeNull()
    for (const malo of [{ kcal100: 903 }, { kcal100: -1 }, { kcal100: '30' }, { unidad: 'oz' }, { envase: 0 }, { envase: 9000 }, { nombre: ' ' }])
      expect((await h.call('PUT', '/producto/0097339025019', { ...etiqueta, ...malo })).status, JSON.stringify(malo)).toBe(400)
  })

  it('un código que nadie tiene da 404; al darlo de alta, ya lo reconoce', async () => {
    red(Response.json({ status: 0 }), off({ product_name: '' }))
    const h = createHarness()
    for (const codigo of ['12345678', '12345679']) expect((await h.call('GET', `/producto/${codigo}`)).status).toBe(404)
    await h.call('PUT', '/producto/12345678', { nombre: 'Gansito', kcal: 200 })
    expect((await h.call('GET', '/producto/12345678')).body).toMatchObject({ nombre: 'Gansito', kcal100: null, kcalUna: 200 })
    expect((await h.call('PUT', '/producto/12345678', { nombre: 'Gansito', kcal: -1 })).status).toBe(400)
    expect((await h.call('GET', '/producto/abc')).status).toBe(404)
  })

  it('por nombre: solo los que traen calorías; si no contesta, lo dice', async () => {
    red(Response.json({ hits: [{ code: '1', product_name: 'Sin datos', nutriments: {} }, { code: '7501011123588', product_name: 'Doritos', brands: ['xx:doritos'], nutriments: { 'energy-kcal_100g': 500 } }] }), new Response('', { status: 503 }), new Response('', { status: 429 }))
    const h = createHarness()
    expect((await h.call('GET', '/marcas?q=doritos')).body.productos).toMatchObject([{ codigo: '7501011123588', nombre: 'Doritos', marca: 'doritos', kcal100: 500 }])
    expect((await h.call('GET', '/marcas?q=doritos')).status).toBe(502)
    expect((await h.call('GET', '/marcas?q=doritos')).status).toBe(429)
    expect((await h.call('GET', '/marcas?q=a')).status).toBe(400)
  })
})

describe('la guía del día', () => {
  it('sin perfil no hay guía; con perfil, sale de la actividad que dijo', async () => {
    const h = createHarness()
    expect((await h.call('GET', '/todo')).body.guia).toBeNull()
    expect((await h.call('PUT', '/perfil', perfil)).body.guia).toEqual(guiaDe(perfil, null))
  })

  it('con 3 días o más de pasos en Vital, usa lo que se movió de verdad; si no, no', async () => {
    const dia = (n: number, pasos: number | null) => ({ fecha: sumarDias(hoy, -n), pasos, kcalPasos: pasos ? 300 : 0, kcalEjercicio: 0 })
    const movimiento = vi.fn(async () => [dia(1, 6000), dia(2, 6000), dia(3, null)])
    const h = createHarness({ VITAL: vitalFalso({ movimiento }) })
    await h.call('PUT', '/perfil', perfil)
    expect((await h.call('GET', '/todo')).body.guia.base).toBe('perfil')
    movimiento.mockResolvedValue([dia(1, 6000), dia(2, 6000), dia(3, 6000)])
    expect((await h.call('GET', '/todo')).body.guia).toEqual(guiaDe(perfil, 300))
    movimiento.mockRejectedValue(new Error('no existe'))
    expect((await h.call('GET', '/todo')).body.guia.base).toBe('perfil')
  })

  it('nunca pide comer de menos', () => {
    for (const peso of [40, 55, 70, 98, 160])
      for (const altura of [145, 170, 190])
        for (const edad of [18, 40, 85])
          for (const objetivo of ['mejor', 'bajar', 'musculo'] as const) {
            const p: Perfil = { peso, altura, edad, actividad: 'poca', objetivo }
            const { kcal } = guiaDe(p, 0)
            const gasto = reposo(p)
            expect(kcal).toBeGreaterThanOrEqual(Math.min(gasto, 1500) - 25)
            expect(kcal).toBeGreaterThanOrEqual(gasto / 1.2 - 25)
            expect(kcal).toBeGreaterThanOrEqual(gasto * 0.85 - 25)
            if (peso / (altura / 100) ** 2 < 18.5) expect(kcal).toBeGreaterThanOrEqual(gasto - 25)
          }
  })
})
