// E2E sin dependencias: Chrome (por CDP) → PWA compilada → `wrangler dev` con D1 local temporal.
// Solo Groq es falso. Uso: pnpm e2e  (CHROME=/ruta si no es google-chrome; FOTOS=dir guarda capturas)
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PUERTO = 8799
const URL_APP = `http://localhost:${PUERTO}`
const LLAVE = 'llave-e2e'
const tmp = mkdtempSync(join(tmpdir(), 'vianda-e2e-'))
const procesos = []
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
const api = async (path) => (await fetch(`${URL_APP}/api${path}`, { headers: { authorization: `Bearer ${LLAVE}` } })).json()
const producto = async (nombre) => (await api('/todo')).productos.find((p) => p.nombre === nombre)

const receta = (nombre, productos, comprar) => ({
  nombre, minutos: 12, aparato: 'horno', comprar, pasos: ['Hornea a 180 °C por 8 min.'], ingredientes: productos.map((producto) => ({ producto, cantidad: '1 pieza' })),
})
const groq = createServer((_, res) => {
  const recetas = [receta('Torta de huevo', ['Huevo', 'Lechuga', 'Bolillo'], null), receta('Inventada', ['Salmón'], null), receta('Huevo con jitomate', ['Huevo'], 'Jitomate')]
  res.setHeader('content-type', 'application/json').end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ recetas }) } }] }))
})

try {
  await new Promise((r) => groq.listen(0, '127.0.0.1', r))
  const estado = ['--persist-to', join(tmp, 'd1')]
  const m = spawnSync('pnpm', ['exec', 'wrangler', 'd1', 'migrations', 'apply', 'vianda', '--local', ...estado], { encoding: 'utf8', env: { ...process.env, CI: '1' } })
  assert.equal(m.status, 0, m.stdout + m.stderr)
  const w = lanzar('pnpm', ['exec', 'wrangler', 'dev', '--port', String(PUERTO), ...estado, '--var', `SYNC_TOKEN:${LLAVE}`, '--var', 'GROQ_API_KEY:x', '--var', `GROQ_URL:http://127.0.0.1:${groq.address().port}`])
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
  // Toca el primer elemento visible cuyo texto o aria-label es exactamente ese.
  const tocar = (selector, texto) => hasta(`tocar "${texto}"`, () => js(`(() => {
    const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => !e.disabled && (e.getAttribute('aria-label') ?? e.innerText).trim() === ${JSON.stringify(texto)})
    e?.click(); return !!e })()`))
  const escribir = async (selector, texto) => {
    await hasta(selector, () => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e?.focus(); e?.select?.(); return !!e })()`))
    await cdp('Input.insertText', { text: texto })
  }
  const foto = async (nombre) => {
    if (process.env.FOTOS) writeFileSync(join(process.env.FOTOS, `${nombre}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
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

  await tocar('label', 'Crema')
  await hasta('Crema en la base', async () => (await producto('Crema')).hay)
  await ver('Por comprar 5')
  await tocar('label', 'Crema')
  await hasta('Crema de regreso', async () => !(await producto('Crema')).hay)
  await escribir('input[aria-label=Producto]', 'Brócoli')
  await tocar('button', 'Agregar')
  await hasta('Brócoli en la base', async () => (await producto('Brócoli'))?.grupo === 'verdura')
  console.log('✓ marcar, desmarcar y agregar llegan a la base')

  await tocar('button', 'Editar')
  await js(`(() => { const s = document.querySelector('select[aria-label="Grupo de Brócoli"]'); s.value = 'extra'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await hasta('grupo en la base', async () => (await producto('Brócoli')).grupo === 'extra')
  await foto('editar')
  await tocar('button', 'Eliminar Brócoli')
  await tocar('button', 'Confirmar: eliminar Brócoli')
  await hasta('Brócoli borrado', async () => !(await producto('Brócoli')))
  await tocar('button', 'Listo')
  console.log('✓ cambiar de grupo y borrar llegan a la base')

  await senal(false)
  await tocar('label', 'Totopos')
  await ver('Sin conexión')
  assert.equal((await producto('Totopos')).hay, false)
  await senal(true)
  await js(`window.dispatchEvent(new Event('online'))`)
  await hasta('Totopos en la base', async () => (await producto('Totopos')).hay)
  console.log('✓ lo marcado sin señal se manda al volver')

  await tocar('a', 'Perfil')
  await escribir('input[name=peso]', '80')
  await escribir('input[name=altura]', '175')
  await escribir('input[name=edad]', '35')
  await js(`document.querySelector('select[name=objetivo]').value = 'musculo'`)
  await tocar('button', 'Guardar')
  await ver('1 palma y media')
  assert.deepEqual((await api('/todo')).perfil, { peso: 80, altura: 175, edad: 35, actividad: 'poca', objetivo: 'musculo' })
  await foto('perfil')
  console.log('✓ el perfil se guarda y cambia las porciones')

  await tocar('a', '¿Qué cocino?')
  await tocar('button', 'Dame ideas')
  await ver('Torta de huevo')
  assert.equal(await js(`document.body.innerText.includes('Inventada')`), false)
  await foto('cocinar')
  await tocar('button', 'Agregar al mandado')
  await hasta('Jitomate en el mandado', async () => (await producto('Jitomate'))?.hay === false)
  await tocar('button', 'Guardar receta')
  await hasta('receta en la base', async () => (await api('/todo')).recetas[0]?.nombre === 'Torta de huevo')
  await cdp('Page.reload')
  await ver('Guardadas 1')
  await js(`document.querySelector('.receta').open = true`)
  await tocar('button', 'Eliminar Torta de huevo')
  await tocar('button', 'Confirmar: eliminar Torta de huevo')
  await hasta('receta borrada', async () => !(await api('/todo')).recetas.length)
  console.log('✓ pedir recetas, mandar al mandado, guardar y borrar')
} finally {
  groq.close()
  for (const p of procesos) try { process.kill(-p.pid) } catch { /* ya cerró */ }
  await new Promise((r) => setTimeout(r, 500))
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
}
