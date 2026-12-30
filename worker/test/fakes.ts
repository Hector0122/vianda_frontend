// Dobles de prueba: un D1 sobre node:sqlite que corre las migraciones reales
// y un fetch falso para Groq.
// Solo implementa lo que usa el Worker.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { vi } from 'vitest'
import worker from '../src/index'
import type { Env } from '../src/env'

class FakeStatement {
  args: SQLInputValue[] = []
  constructor(private db: DatabaseSync, private sql: string) {}
  bind(...args: unknown[]) {
    this.args = args as SQLInputValue[]
    return this
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.args) as T | undefined) ?? null
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.args) as T[] }
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.args)
    return { meta: { changes: Number(r.changes) } }
  }
}

export function createFakeD1() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  const dir = fileURLToPath(new URL('../migrations/', import.meta.url).href)
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(dir + f, 'utf-8'))
  const d1 = {
    prepare: (sql: string) => new FakeStatement(db, sql),
    async batch(stmts: FakeStatement[]) {
      db.exec('BEGIN')
      try {
        const out = []
        for (const s of stmts) out.push(await s.all())
        db.exec('COMMIT')
        return out
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
  return { d1: d1 as unknown as D1Database, sqlite: db }
}

/** Groq falso: cada llamada devuelve el siguiente contenido (el último se repite). */
export function mockGroq(...respuestas: unknown[]) {
  const spy = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    const r = respuestas[Math.min(spy.mock.calls.length, respuestas.length) - 1]
    return r instanceof Response ? r : Response.json({ choices: [{ message: { content: JSON.stringify(r) } }] })
  })
  vi.stubGlobal('fetch', spy)
  return spy
}

export const TOKEN = 'test-token-0123456789'

export function createHarness(env: Partial<Env> = {}) {
  const { d1, sqlite } = createFakeD1()
  const fullEnv: Env = {
    DB: d1,
    ASSETS: { fetch: async () => new Response('<!doctype html>PWA', { headers: { 'content-type': 'text/html' } }) } as unknown as Fetcher,
    SYNC_TOKEN: TOKEN,
    GROQ_API_KEY: 'groq-key',
    AI: {} as Ai,
    ...env,
  }
  // Lo que el Worker deja para después de contestar: `call` lo espera.
  const despues: Promise<unknown>[] = []
  const ctx = { waitUntil: (p: Promise<unknown>) => void despues.push(p) }
  const call = async (method: string, path: string, body?: unknown, token: string | null = TOKEN) => {
    const headers: Record<string, string> = {}
    if (token !== null) headers.authorization = `Bearer ${token}`
    if (body !== undefined) headers['content-type'] = 'application/json'
    const res = await worker.fetch(
      new Request(`https://vianda.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
      fullEnv,
      ctx,
    )
    await Promise.all(despues.splice(0))
    return { status: res.status, body: (await res.json()) as any }
  }
  return { env: fullEnv, call, sqlite }
}
