// E2E sin dependencias: Chrome (por CDP) → PWA compilada → `wrangler dev` con D1 local temporal.
// Solo Groq y la IA de fotos son falsos. Uso: pnpm e2e  (CHROME=/ruta si no es google-chrome; FOTOS=dir guarda capturas)
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PUERTO = 8799
const URL_APP = `http://localhost:${PUERTO}`
const LLAVE = 'llave-e2e'
const tmp = mkdtempSync(join(tmpdir(), 'vianda-e2e-'))
const procesos = []
const DIST = new URL('../../web/dist/', import.meta.url)
const compilado = ['index.html', 'sw.js'].map((f) => [new URL(f, DIST), readFileSync(new URL(f, DIST), 'utf8')])
const lanzar = (cmd, args) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  p.salida = ''
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (p.salida += d))
  procesos.push(p)
  return p
}
const hasta = async (que, f, ms = 20_000) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((r) => setTimeout(r, 100))) {
    const v = await Promise.resolve().then(f).catch(() => null)
    if (v) return v
  }
  throw new Error(`No pasó a tiempo: ${que}`)
}
const api = async (path, method = 'GET', body) => (await fetch(`${URL_APP}/api${path}`, { method, headers: { authorization: `Bearer ${LLAVE}` }, body: body && JSON.stringify(body) })).json()
const producto = async (nombre) => (await api('/todo')).productos.find((p) => p.nombre === nombre)

const porciones = (productos) => productos.map((producto) => ({ producto, cantidad: '1 pieza' }))
const receta = (nombre, productos, compras = []) => ({
  nombre, minutos: 12, aparato: 'horno', pasos: ['Hornea a 180 °C por 8 min.'], ingredientes: porciones(productos), faltan: porciones(compras), foto: `Plate of ${nombre}`,
})
const FOTO = 'R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=' // GIF de 1×1
const fotosPedidas = []
const groq = createServer(async (req, res) => {
  let cuerpo = ''
  for await (const d of req) cuerpo += d
  if (req.url === '/foto') {
    fotosPedidas.push(JSON.parse(cuerpo).prompt)
    return res.end(JSON.stringify({ image: FOTO }))
  }
  const recetas = cuerpo.includes('no va a salir a comprar')
    ? [receta('Torta de huevo', ['Huevo', 'Lechuga', 'Pan Bimbo']), receta('Inventada', ['Salmón', 'Lechuga'])]
    : [receta('Tostadas de atún', ['Atún', 'Lechuga', 'Mayonesa'], ['Aguacate', 'Tostadas'])]
  res.setHeader('content-type', 'application/json').end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ recetas }) } }] }))
})

try {
  await new Promise((r) => groq.listen(0, '127.0.0.1', r))
  const estado = ['--persist-to', join(tmp, 'd1')]
  const m = spawnSync('pnpm', ['exec', 'wrangler', 'd1', 'migrations', 'apply', 'vianda', '--local', ...estado], { encoding: 'utf8', env: { ...process.env, CI: '1' } })
  assert.equal(m.status, 0, m.stdout + m.stderr)
  const w = lanzar('pnpm', ['exec', 'wrangler', 'dev', '--local', '--port', String(PUERTO), ...estado, '--var', `SYNC_TOKEN:${LLAVE}`, '--var', 'GROQ_API_KEY:x', '--var', `GROQ_URL:http://127.0.0.1:${groq.address().port}`, '--var', `FOTO_URL:http://127.0.0.1:${groq.address().port}/foto`])
  await hasta('wrangler dev', async () => (await api('/todo')).productos, 60_000).catch((e) => { throw new Error(`${e.message}\n${w.salida}`) })

  const chrome = lanzar(process.env.CHROME ?? 'google-chrome', ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${join(tmp, 'chrome')}`, '--window-size=390,844', 'about:blank'])
  const puertoCdp = await hasta('Chrome', () => /127\.0\.0\.1:(\d+)/.exec(chrome.salida)?.[1])
  const pagina = await hasta('pestaña', async () => (await (await fetch(`http://127.0.0.1:${puertoCdp}/json`)).json()).find((t) => t.type === 'page'))
  const ws = new WebSocket(pagina.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let n = 0
  const espera = new Map()
  ws.onmessage = ({ data }) => {
    const d = JSON.parse(data)
    espera.get(d.id)?.(d)
    espera.delete(d.id)
  }
  const cdp = (method, params = {}) => new Promise((ok, mal) => {
    espera.set(++n, (d) => (d.error ? mal(new Error(d.error.message)) : ok(d.result)))
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  const js = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const ver = (texto) => hasta(`ver "${texto}"`, () => js(`document.body.innerText.includes(${JSON.stringify(texto)})`))
  // Toca de verdad (con el ratón) el primer elemento con ese texto o aria-label; falla si algo lo tapa.
  const tocar = async (selector, texto) => {
    const punto = await hasta(`tocar "${texto}"`, () => js(`(() => {
      const limpio = (e) => (e.getAttribute('aria-label') ?? e.innerText).replace(/\\p{Extended_Pictographic}|\\uFE0F/gu, '').replace(/\\s+/g, ' ').trim()
      const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => !e.disabled && limpio(e) === ${JSON.stringify(texto)})
      if (!e) return null
      e.scrollIntoView({ block: 'center' })
      const c = e.getBoundingClientRect(), x = c.x + c.width / 2, y = c.y + c.height / 2
      return e.contains(document.elementFromPoint(x, y)) ? { x, y } : null })()`))
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, ...punto, button: 'left', clickCount: 1 })
  }
  const escribir = async (selector, texto) => {
    await hasta(selector, () => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e?.focus(); e?.select?.(); return !!e })()`))
    await cdp('Input.insertText', { text: texto })
  }
  const foto = async (nombre) => {
    if (!process.env.FOTOS) return
    await js(`scrollTo(0, 0)`)
    for (const value of ['light', 'dark']) {
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] })
      await new Promise((r) => setTimeout(r, 300))
      writeFileSync(join(process.env.FOTOS, `${nombre}-${value}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    }
  }
  const senal = (hay) => cdp('Network.emulateNetworkConditions', { offline: !hay, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })

  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await cdp('Network.enable')
  await cdp('Page.navigate', { url: URL_APP })

  await escribir('input[type=password]', 'mala')
  await tocar('button', 'Entrar')
  await ver('Esa llave no es')
  await escribir('input[type=password]', LLAVE)
  await tocar('button', 'Entrar')
  await ver('Por comprar 6')
  await foto('despensa')
  console.log('✓ entra solo con la llave correcta')

  await tocar('button', 'Huevo')
  await hasta('Huevo se acabó', async () => !(await producto('Huevo')).hay)
  await tocar('button', 'Por comprar 7')
  await foto('comprar')
  await tocar('label', 'Huevo')
  await hasta('Huevo comprado', async () => (await producto('Huevo')).hay)
  await escribir('input[aria-label=Producto]', 'Kiwi')
  await tocar('button', 'Agregar')
  await hasta('Kiwi en el mandado', async () => (await producto('Kiwi'))?.hay === false)
  await tocar('button', 'Eliminar Kiwi')
  await tocar('button', 'Confirmar: eliminar Kiwi')
  await hasta('Kiwi borrado', async () => !(await producto('Kiwi')))
  console.log('✓ se acabó, comprado, agregar y borrar del mandado llegan a la base')

  await tocar('button', 'En casa 29')
  await escribir('input[aria-label=Producto]', 'Brócoli')
  await tocar('button', 'Agregar')
  await hasta('Brócoli en casa', async () => (await producto('Brócoli'))?.hay)
  await tocar('button', 'Editar o borrar')
  await js(`(() => { const s = document.querySelector('select[aria-label="Grupo de Brócoli"]'); s.value = 'extra'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await hasta('grupo en la base', async () => (await producto('Brócoli')).grupo === 'extra')
  await tocar('button', 'Eliminar Bolillo')
  await tocar('button', 'Confirmar: eliminar Bolillo')
  await hasta('Bolillo borrado', async () => !(await producto('Bolillo')))
  await foto('editar')
  await tocar('button', 'Listo')
  await tocar('button', 'Agregar Jitomate al mandado')
  await hasta('Jitomate en el mandado', async () => (await producto('Jitomate'))?.hay === false)
  console.log('✓ agregar, cambiar de grupo, borrar y sugerencias de En casa llegan a la base')

  await senal(false)
  await tocar('button', 'Sal')
  await ver('Sin conexión')
  assert.equal((await producto('Sal')).hay, true)
  await senal(true)
  await js(`window.dispatchEvent(new Event('online'))`)
  await hasta('Sal en la base', async () => !(await producto('Sal')).hay)
  console.log('✓ lo marcado sin señal se manda al volver')

  await api('/productos', 'POST', { nombre: 'Desde otro cel' })
  await js(`document.dispatchEvent(new Event('visibilitychange'))`)
  await tocar('button', 'Por comprar 9')
  await ver('Desde otro cel')
  console.log('✓ al volver a la app se ve lo cambiado en otro dispositivo')

  await tocar('a', 'Mi plato')
  await escribir('input[name=peso]', '80')
  await escribir('input[name=altura]', '175')
  await escribir('input[name=edad]', '35')
  await js(`document.querySelector('select[name=objetivo]').value = 'musculo'`)
  await tocar('button', 'Guardar')
  await ver('1 palma y media')
  assert.deepEqual((await api('/todo')).perfil, { peso: 80, altura: 175, edad: 35, actividad: 'poca', objetivo: 'musculo' })
  await foto('plato')
  console.log('✓ el perfil se guarda y cambia las porciones')

  await tocar('a', 'Cocinar')
  await tocar('button', 'Dulce')
  await ver('Torta de huevo')
  assert.equal(await js(`document.body.innerText.includes('Inventada')`), false)
  await ver('Tienes todo')
  await hasta('foto de la idea', () => js(`document.querySelector('.receta img.foto')?.naturalWidth > 0`))
  assert.match(fotosPedidas[0], /Plate of Torta de huevo/)
  await foto('cocinar')
  await tocar('button', 'Ir de compras')
  await tocar('button', 'Dame ideas')
  await ver('Te falta: Aguacate, Tostadas')
  await foto('compras')
  await tocar('summary', await js(`document.querySelector('.receta summary').innerText.replace(/\\p{Extended_Pictographic}|\\uFE0F/gu, '').replace(/\\s+/g, ' ').trim()`))
  await ver('Hornea a 180')
  await foto('receta')
  await tocar('button', 'Agregar lo que falta al mandado')
  await hasta('lo que falta en el mandado', async () => (await producto('Aguacate'))?.hay === false && (await producto('Tostadas'))?.hay === false)
  await ver('Ya está en el mandado')
  await tocar('button', 'Guardar receta')
  await hasta('receta en la base', async () => (await api('/todo')).recetas[0]?.nombre === 'Tostadas de atún')
  await tocar('a', 'Guardadas')
  await ver('Tus recetas')
  await cdp('Page.reload')
  await ver('Tostadas de atún')
  assert.equal(await js('location.pathname'), '/guardadas')
  await hasta('foto de la guardada', () => js(`document.querySelector('.receta img.foto')?.naturalWidth > 0`))
  assert.equal(fotosPedidas.length, 2, 'al recargar, la foto sale del navegador sin generar otra')
  await foto('guardadas')
  await tocar('button', 'Eliminar Tostadas de atún')
  await tocar('button', 'Confirmar: eliminar Tostadas de atún')
  await hasta('receta borrada', async () => !(await api('/todo')).recetas.length)
  await ver('Las recetas que guardes')
  console.log('✓ recetas con lo que hay, ir de compras, mandar lo que falta, guardar y borrar')

  await tocar('a', 'Despensa')
  await escribir('input[aria-label=Producto]', 'Borrador')
  await js(`window.vieja = true; navigator.serviceWorker.addEventListener('controllerchange', () => (window.llego = true))`)
  const [[index, html], [sw, codigo]] = compilado
  writeFileSync(index, html.replace('<title>Vianda', '<title>Vianda nueva'))
  writeFileSync(sw, codigo.replace(/(url:"index\.html",revision:")\w+/, '$1nueva'))
  // Al volver a la ventana la busca; se repite porque wrangler tarda en ver los archivos.
  const volver = () => js(`window.dispatchEvent(new Event('focus'))`)
  await hasta('versión nueva instalada', async () => (await volver(), js('window.llego')))
  await volver()
  await new Promise((r) => setTimeout(r, 1000))
  assert.deepEqual(await js(`[window.vieja, document.querySelector('input[aria-label=Producto]').value]`), [true, 'Borrador'])
  await tocar('a', 'Cocinar')
  await volver()
  await hasta('recarga sola', () => js(`!window.vieja && document.title === 'Vianda nueva'`))
  await ver('Te falta: Aguacate, Tostadas')
  console.log('✓ se actualiza sola al volver, sin borrar lo que se escribe ni las ideas')
} finally {
  for (const [archivo, original] of compilado) writeFileSync(archivo, original)
  groq.close()
  for (const p of procesos) try { process.kill(-p.pid) } catch { /* ya cerró */ }
  await new Promise((r) => setTimeout(r, 500))
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
}
