import { HttpError, type Env } from './env'

/** Una consulta a Groq que contesta con JSON de esa forma. 429 si van muchas seguidas; lo demás que falle, lanza. */
export async function pedirJson(
  env: Env,
  p: { modelo: string; nombre: string; esquema: object; sistema: string; entrada: unknown; temperatura: number; tokens: number; ms: number },
): Promise<unknown> {
  const res = await fetch(env.GROQ_URL ?? 'https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: p.modelo,
      temperature: p.temperatura,
      // El razonamiento cuenta contra este tope, y Groq lo cuenta completo contra el límite por minuto.
      max_completion_tokens: p.tokens,
      reasoning_effort: 'low',
      response_format: { type: 'json_schema', json_schema: { name: p.nombre, strict: true, schema: p.esquema } },
      messages: [
        { role: 'system', content: p.sistema },
        { role: 'user', content: JSON.stringify(p.entrada) },
      ],
    }),
    signal: AbortSignal.timeout(p.ms),
  })
  if (res.status === 429) throw new HttpError(429, 'Muchas consultas seguidas. Espera un minuto e intenta de nuevo.')
  if (!res.ok) throw new Error(`groq ${res.status} ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return JSON.parse(data.choices?.[0]?.message?.content ?? '')
}
