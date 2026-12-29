import { afterEach, vi } from 'vitest'
import { createHarness, mockGroq, TOKEN } from './fakes'

afterEach(() => vi.unstubAllGlobals())

const receta = (nombre: string, productos: string[], comprar: string | null = null) => ({
  nombre, minutos: 15, aparato: 'horno', comprar, pasos: ['Hornea a 180 °C por 5 min.'],
  ingredientes: productos.map((producto) => ({ producto, cantidad: '1 pieza' })),
})
const buena = (n: string) => receta(n, ['Huevo', 'Lechuga'])
const perfil = { peso: 83.7, altura: 178, edad: 37, actividad: 'media', objetivo: 'musculo' }

it('sin la llave correcta: 401; sin SYNC_TOKEN no entra nadie', async () => {
  expect((await createHarness().call('GET', '/todo', undefined, null)).status).toBe(401)
  expect((await createHarness().call('GET', '/todo', undefined, TOKEN + 'x')).status).toBe(401)
  expect((await createHarness({ SYNC_TOKEN: undefined }).call('GET', '/todo')).status).toBe(401)
})

describe('despensa', () => {
  it('arranca con la lista de Keep: 29 en casa y 6 por comprar', async () => {
    const { body } = await createHarness().call('GET', '/todo')
    expect(body.productos.filter((p: any) => p.hay)).toHaveLength(29)
    expect(body.productos.filter((p: any) => !p.hay).map((p: any) => p.nombre).sort()).toEqual(['Crema', 'Papas', 'Queso panela', 'Salchicha', 'Salsa verde', 'Totopos'])
    expect(body).toMatchObject({ perfil: null, recetas: [], porciones: { palmas: 1, punos: 1 } })
  })

  it('marcar, cambiar de grupo y borrar se guardan', async () => {
    const h = createHarness()
    const leer = async (nombre: string) => (await h.call('GET', '/todo')).body.productos.find((p: any) => p.nombre === nombre)
    const { id } = await leer('Crema')
    await h.call('PATCH', `/productos/${id}`, { hay: true })
    expect(await leer('Crema')).toMatchObject({ hay: true, grupo: 'extra' })
    await h.call('PATCH', `/productos/${id}`, { grupo: 'ocasional' })
    expect(await leer('Crema')).toMatchObject({ hay: true, grupo: 'ocasional' })
    await h.call('DELETE', `/productos/${id}`)
    expect(await leer('Crema')).toBeUndefined()
    expect((await h.call('PATCH', `/productos/${id}`, { hay: true })).status).toBe(404)
  })

  it('agregar algo que ya existía sin acento no lo duplica: vuelve a "falta"', async () => {
    const h = createHarness()
    expect((await h.call('POST', '/productos', { nombre: ' Jitomate ' })).body).toMatchObject({ nombre: 'Jitomate', grupo: 'verdura', hay: false })
    expect((await h.call('POST', '/productos', { nombre: 'jamon' })).body).toMatchObject({ nombre: 'Jamón', hay: false })
    expect((await h.call('GET', '/todo')).body.productos).toHaveLength(36)
  })

  it('valida la entrada', async () => {
    const h = createHarness()
    for (const nombre of ['', '  ', '!!', 'x'.repeat(61), 5]) expect((await h.call('POST', '/productos', { nombre })).status).toBe(400)
    for (const cambio of [{}, { hay: 1 }, { grupo: 'x' }]) expect((await h.call('PATCH', '/productos/p01', cambio)).status).toBe(400)
  })
})

it('el perfil se guarda, se reemplaza y ajusta las porciones', async () => {
  const h = createHarness()
  expect((await h.call('PUT', '/perfil', { ...perfil, edad: 12 })).status).toBe(400)
  expect((await h.call('PUT', '/perfil', { ...perfil, objetivo: 'x' })).status).toBe(400)
  await h.call('PUT', '/perfil', { ...perfil, peso: 70 })
  const guardado = (await h.call('PUT', '/perfil', perfil)).body
  expect(guardado.porciones.palmas).toBeGreaterThan(1)
  expect((await h.call('GET', '/todo')).body).toMatchObject({ perfil, porciones: guardado.porciones })
})

describe('cocinar', () => {
  it('manda lo que hay y las porciones, nunca el peso, la altura ni la edad', async () => {
    const h = createHarness()
    await h.call('PUT', '/perfil', perfil)
    const spy = mockGroq({ recetas: [buena('A')] })
    await h.call('POST', '/cocinar', { antojo: 'maruchan' })
    const enviado = JSON.parse(String(spy.mock.calls[0][1]!.body))
    const entrada = JSON.parse(enviado.messages[1].content)
    const nombres = entrada.hay.map((p: any) => p.nombre)
    expect(nombres).toContain('Huevo')
    expect(nombres).not.toContain('Crema') // falta
    expect(nombres).not.toContain('Jabón zote') // hogar
    expect(Object.keys(entrada).sort()).toEqual(['antojo', 'hay', 'porcionPorComida'])
    expect(JSON.stringify(enviado)).not.toMatch(/83\.7|178|"edad"|"peso"/)
  })

  it('descarta las que rompen reglas y deja dos de casa y una con compra', async () => {
    mockGroq({
      recetas: [receta('Sin verdura', ['Huevo', 'Bolillo']), buena('A'), receta('Inventada', ['Salmón', 'Lechuga']), buena('B'), buena('C'),
        receta('Con jitomate', ['Huevo', 'Bolillo'], 'Jitomate'), receta('Con pepino', ['Huevo'], 'Pepino')],
    })
    const r = await createHarness().call('POST', '/cocinar', {})
    expect(r.status).toBe(200)
    expect(r.body.recetas.map((x: any) => x.nombre)).toEqual(['A', 'B', 'Con jitomate'])
  })

  it('si ninguna sirve reintenta una vez, y si tampoco, avisa', async () => {
    let spy = mockGroq({ recetas: [receta('Mala', ['Bolillo'])] }, { recetas: [buena('A')] })
    expect((await createHarness().call('POST', '/cocinar', {})).body.recetas).toHaveLength(1)
    expect(spy).toHaveBeenCalledTimes(2)
    spy = mockGroq('no es json de recetas')
    expect((await createHarness().call('POST', '/cocinar', {})).status).toBe(502)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('límite de Groq: 429 claro y sin reintentar', async () => {
    const spy = mockGroq(new Response('rate', { status: 429 }))
    expect((await createHarness().call('POST', '/cocinar', {})).status).toBe(429)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('sin proteína ni verdura, o sin GROQ_API_KEY, no llama a Groq', async () => {
    const spy = mockGroq({})
    const h = createHarness()
    h.sqlite.exec("UPDATE productos SET hay = 0 WHERE grupo IN ('proteina', 'verdura')")
    expect((await h.call('POST', '/cocinar', {})).status).toBe(422)
    expect((await createHarness({ GROQ_API_KEY: undefined }).call('POST', '/cocinar', {})).status).toBe(503)
    expect(spy).not.toHaveBeenCalled()
  })
})

it('guardar una receta y quitarla', async () => {
  const h = createHarness()
  const { status, body } = await h.call('POST', '/recetas', buena('Molletes'))
  expect(status).toBe(201)
  expect((await h.call('GET', '/todo')).body.recetas).toEqual([{ id: body.id, ...buena('Molletes') }])
  expect((await h.call('POST', '/recetas', { nombre: 'x' })).status).toBe(400)
  await h.call('DELETE', `/recetas/${body.id}`)
  expect((await h.call('GET', '/todo')).body.recetas).toEqual([])
})
