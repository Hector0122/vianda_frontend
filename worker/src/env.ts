import type { Vital } from './vital'

export interface Env {
  DB: D1Database
  /** La PWA (../web/dist). */
  ASSETS: Fetcher
  /** Llave personal: todo /api/* exige `Authorization: Bearer <SYNC_TOKEN>`. */
  SYNC_TOKEN?: string
  GROQ_API_KEY?: string
  /** Workers AI: las fotos de las recetas. */
  AI: Ai
  /** Vital (service binding a su clase `Buzon`). Sin él, nada se le manda. */
  VITAL?: Vital
  /** Solo para la prueba E2E: apunta a un Groq falso. */
  GROQ_URL?: string
  /** Solo para la prueba E2E: apunta a una IA de fotos falsa. */
  FOTO_URL?: string
}

/** Error con estado HTTP; index.ts lo convierte en `{ error }`. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}
