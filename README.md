# Vianda

https://vianda.hectorparamo.workers.dev

Qué cocinar con lo que hay en casa, usando solo horno freidora y microondas. PWA personal.

- **Despensa**: lo marcado está en casa; lo desmarcado es la lista del mandado. Marcar funciona sin señal.
- **¿Qué cocino?**: Groq propone y el Worker descarta lo que rompe las reglas (`worker/src/recetas.ts`): solo lo que hay,
  siempre proteína y verdura, máximo una cosa "de vez en cuando".
- **Perfil**: peso, altura, edad, actividad y objetivo → porciones en palmas y puños (`worker/src/porciones.ts`).
  A Groq solo van las porciones.

Misma base que gamevault: `web/` (React + Vite) y `worker/` (Cloudflare Worker + D1, sirve también la PWA).
Todo `/api/*` exige la llave personal `SYNC_TOKEN`.

## Local

```sh
cd worker
pnpm install
cp .dev.vars.example .dev.vars   # pon tu GROQ_API_KEY
pnpm migrate:local
pnpm build:web
pnpm dev                         # http://localhost:8787, entra con la SYNC_TOKEN de .dev.vars
```

## Pruebas

```sh
cd web && pnpm test
cd worker && pnpm typecheck && pnpm test
cd worker && pnpm e2e            # Chrome real + Worker y D1 locales; solo Groq es falso
```

## Desplegar (desde worker/, con `wrangler login`)

```sh
pnpm exec wrangler d1 create vianda          # la primera vez: copia el database_id a wrangler.jsonc
pnpm migrate:remote
pnpm run deploy
pnpm exec wrangler secret put SYNC_TOKEN     # una llave larga y aleatoria: openssl rand -hex 32
pnpm exec wrangler secret put GROQ_API_KEY
```
