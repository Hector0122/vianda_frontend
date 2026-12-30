import { afterEach, vi } from 'vitest'
import worker from '../src/index'
import { createHarness, mockGroq, TOKEN } from './fakes'

afterEach(() => vi.unstubAllGlobals())

const receta = (nombre: string, productos: string[], ...compras: string[]) => ({
  nombre, minutos: 15, aparato: 'horno', faltan: compras.map((producto) => ({ producto, cantidad: '1 pieza' })), pasos: ['Hornea a 180 °C por 5 min.'],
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

  it('con lo que tengo: descarta las que rompen reglas o piden comprar', async () => {
    const spy = mockGroq({
      recetas: [receta('Sin verdura', ['Huevo', 'Bolillo']), buena('A'), receta('Inventada', ['Salmón', 'Lechuga']), receta('Compra', ['Huevo', 'Lechuga'], 'Jitomate'), buena('B')],
    })
    const r = await createHarness().call('POST', '/cocinar', { modo: 'casa' })
    expect(r.status).toBe(200)
    expect(r.body.recetas.map((x: any) => x.nombre)).toEqual(['A', 'B'])
    expect(JSON.parse(String(spy.mock.calls[0][1]!.body)).messages[0].content).toContain('no va a salir a comprar')
  })

  it('ir de compras: acepta varias cosas y mueve lo que ya hay', async () => {
    const spy = mockGroq({ recetas: [receta('Tostadas', ['Atún'], 'Aguacate', 'Jitomate', 'bolillo')] })
    const r = await createHarness().call('POST', '/cocinar', { modo: 'compras' })
    expect(r.body.recetas[0].ingredientes.map((i: any) => i.producto)).toEqual(['Atún', 'Bolillo'])
    expect(r.body.recetas[0].faltan.map((i: any) => i.producto)).toEqual(['Aguacate', 'Jitomate'])
    expect(JSON.parse(String(spy.mock.calls[0][1]!.body)).messages[0].content).toContain('de 1 a 5 cosas')
  })

  it('ir de compras: lo que se antojó va primero, y todas piden comprar algo', async () => {
    const pescado = { ...receta('Tacos de pescado', ['Lechuga'], 'Filete de pescado'), pasos: ['Hornea el filete de pescado a 190 °C por 10 min.'] }
    mockGroq({ recetas: [buena('Nada que comprar'), ...['A', 'B', 'C'].map((n) => receta(n, ['Huevo'], 'Jitomate')), pescado] })
    const r = await createHarness().call('POST', '/cocinar', { modo: 'compras', antojo: 'filete de pescado' })
    expect(r.body.recetas.map((x: any) => x.nombre)).toEqual(['Tacos de pescado', 'A', 'B'])
  })

  it('ir de compras: si ninguna pide comprar, las muestra en vez de dar error', async () => {
    const spy = mockGroq({ recetas: [buena('A'), buena('B')] })
    const r = await createHarness().call('POST', '/cocinar', { modo: 'compras' })
    expect(r.body.recetas.map((x: any) => x.nombre)).toEqual(['A', 'B'])
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('lo que no hay y viene como "ingrediente" pasa a lo que falta', async () => {
    mockGroq({ recetas: [receta('Tostadas', ['atun', 'Aguacate', 'jitomate'], 'Jitomate')] })
    const { ingredientes, faltan } = (await createHarness().call('POST', '/cocinar', { modo: 'compras' })).body.recetas[0]
    expect(ingredientes.map((i: any) => i.producto)).toEqual(['Atún'])
    expect(faltan.map((i: any) => i.producto)).toEqual(['Aguacate', 'Jitomate'])
    mockGroq({ recetas: [receta('Mucho', ['Huevo', 'Jitomate', 'Aguacate', 'Cebolla'], 'Pepino', 'Apio', 'Limón'), buena('A')] })
    expect((await createHarness().call('POST', '/cocinar', { modo: 'compras' })).body.recetas.map((x: any) => x.nombre)).toEqual(['A'])
  })

  it('ir de compras funciona con la despensa vacía; un modo raro es 400', async () => {
    const h = createHarness()
    h.sqlite.exec('UPDATE productos SET hay = 0')
    const spy = mockGroq({ recetas: [receta('Ensalada', [], 'Huevo', 'Jitomate')] })
    expect((await h.call('POST', '/cocinar', { modo: 'compras' })).body.recetas).toHaveLength(1)
    expect(String(spy.mock.calls[0][1]!.body)).not.toContain('"enum":[]')
    expect((await h.call('POST', '/cocinar', { modo: 'x' })).status).toBe(400)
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

  it('con lo que tengo, sin proteína o verdura, o sin GROQ_API_KEY, no llama a Groq', async () => {
    const spy = mockGroq({})
    const h = createHarness()
    h.sqlite.exec("UPDATE productos SET hay = 0 WHERE grupo = 'verdura'")
    expect((await h.call('POST', '/cocinar', {})).status).toBe(422)
    expect((await createHarness({ GROQ_API_KEY: undefined }).call('POST', '/cocinar', {})).status).toBe(503)
    expect(spy).not.toHaveBeenCalled()
  })
})

it('una receta guardada con el formato viejo llega con el nuevo', async () => {
  const h = createHarness()
  const { faltan: _, ...vieja } = buena('Vieja')
  h.sqlite.prepare("INSERT INTO recetas VALUES ('v1', ?, '2026')").run(JSON.stringify({ ...vieja, comprar: 'Limón' }))
  expect((await h.call('GET', '/todo')).body.recetas).toMatchObject([{ id: 'v1', ...vieja, faltan: [{ producto: 'Limón', cantidad: 'lo necesario' }] }])
})

it('guardar una receta y quitarla', async () => {
  const h = createHarness()
  const { status, body } = await h.call('POST', '/recetas', buena('Molletes'))
  expect(status).toBe(201)
  expect((await h.call('GET', '/todo')).body.recetas).toMatchObject([{ id: body.id, ...buena('Molletes') }])
  expect((await h.call('POST', '/recetas', { nombre: 'x' })).status).toBe(400)
  await h.call('DELETE', `/recetas/${body.id}`)
  expect((await h.call('GET', '/todo')).body.recetas).toEqual([])
})

describe('foto', () => {
  const pedir = (AI: unknown, consulta = '?platillo=Bowl%20of%20soup', token = TOKEN) =>
    worker.fetch(new Request(`https://vianda.test/api/foto${consulta}`, { headers: { authorization: `Bearer ${token}` } }), createHarness({ AI: AI as Ai }).env, { waitUntil: () => {} })

  it('devuelve la imagen y deja que el navegador la conserve', async () => {
    const run = vi.fn(async (_modelo: string, _entrada: { prompt: string }) => ({ image: btoa('jpeg') }))
    const r = await pedir({ run })
    expect(await r.text()).toBe('jpeg')
    expect(r.headers.get('content-type')).toBe('image/jpeg')
    expect(r.headers.get('cache-control')).toContain('private, max-age')
    expect(run.mock.calls[0][1].prompt).toContain('Bowl of soup')
  })

  it('sin llave o sin platillo no gasta; si la IA falla, 502', async () => {
    const run = vi.fn(async () => { throw new Error('se acabó lo gratis') })
    expect((await pedir({ run }, undefined, 'x')).status).toBe(401)
    for (const c of ['', '?platillo=', `?platillo=${'x'.repeat(501)}`]) expect((await pedir({ run }, c)).status).toBe(400)
    expect(run).not.toHaveBeenCalled()
    expect((await pedir({ run })).status).toBe(502)
  })

  it('la descripción se guarda con la receta; si viene mal, la receta no se pierde', async () => {
    const h = createHarness()
    expect((await h.call('POST', '/recetas', { ...buena('A'), foto: 'Egg salad' })).body.foto).toBe('Egg salad')
    expect((await h.call('GET', '/todo')).body.recetas[0].foto).toBe('Egg salad')
    const r = await h.call('POST', '/recetas', { ...buena('B'), foto: 'x'.repeat(501) })
    expect(r.status).toBe(201)
    expect(r.body.foto).toBeUndefined()
  })
})
