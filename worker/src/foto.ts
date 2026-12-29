import { HttpError, type Env } from './env'

const MODELO = '@cf/black-forest-labs/flux-1-schnell'

/** Foto inventada por IA de cómo podría quedar. No se guarda aquí: la conserva el navegador. */
export async function foto(env: Env, platillo: string): Promise<Response> {
  const entrada = { prompt: `Realistic home food photo, one serving on a plain plate or bowl, natural light, no text. Mexican home cooking dish: ${platillo}`, steps: 4 }
  let image: string | undefined
  try {
    const r = env.FOTO_URL ? await (await fetch(env.FOTO_URL, { method: 'POST', body: JSON.stringify(entrada) })).json<{ image?: string }>() : await env.AI.run(MODELO, entrada)
    image = r.image
  } catch (e) {
    console.error('foto: falló', String(e)) // p. ej. se acabó lo gratis del día
  }
  if (!image) throw new HttpError(502, 'No salió la foto')
  // shortcut: cada dispositivo genera la suya; guardarlas en la base si importa que sean la misma.
  return new Response(Uint8Array.from(atob(image), (c) => c.charCodeAt(0)), {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' },
  })
}
