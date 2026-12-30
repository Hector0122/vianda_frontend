# Vianda

https://vianda.hectorparamo.workers.dev

Qué cocinar con lo que hay en casa, usando solo horno freidora y microondas, y qué comes y tomas en el día. PWA personal.

- **Despensa**: "En casa" (toca lo que se acabó) y "Por comprar" (el mandado). Marcar funciona sin señal. El grupo de cada
  producto se propone solo (`worker/src/productos.ts`).
- **Cocinar**: "Con lo que tengo" (sin comprar nada) o "Ir de compras" (pueden faltar hasta 5 cosas). Groq propone y el
  Worker descarta lo que rompe las reglas (`worker/src/recetas.ts`): proteína y verdura siempre (menos en pan y postres), máximo una cosa "de vez en
  cuando", y carne cruda solo al horno y con tiempo suficiente, huevo
  siempre cocido y nada de dulce con salado (la gelatina, solo de postre).
- **Fotos**: cada receta trae una foto inventada por IA de cómo podría quedar (`worker/src/foto.ts`, Workers AI). Unos 58
  neurons por foto y hay 10,000 gratis al día; si se acaban, se ven los dibujos.
- **Guardadas**: las recetas que guardaste, también sin señal.
- **Calorías**: cada receta dice cuántas trae, ingrediente por ingrediente. Salen de una tabla con datos del USDA
  (`worker/src/alimentos.ts`) y de leer la cantidad (`worker/src/cantidades.ts`). La IA nunca pone calorías: solo dice a qué
  alimento de la tabla se parece algo que no está, y se guarda en `equivalencias`. Lo que no se pudo contar se dice.
- **Hoy**: lo que comiste y el agua, por día. Se anota por nombre (busca en la tabla, sin señal), con "La hice" en una receta,
  con el código de barras (el lector de Chrome en Android, `web/src/screens/Escaner.tsx`), por marca, contándolo ("2 tacos y una coca") o
  con las calorías a mano. Marcas y códigos vienen de [Open Food Facts](https://world.openfoodfacts.org) (ODbL): solo se les manda el
  código o lo buscado. Un código que no tienen, o que tienen sin calorías, se completa aquí una vez. Anotar y borrar funcionan sin señal.
- **Guía del día** (`worker/src/guia.ts`): reposo + pasos y ejercicio de la última semana en Vital, o la actividad de Mi plato
  si no hay. Nunca baja del gasto en reposo ni de 1,500, y con peso muy bajo no recorta.
- **Mi plato**: peso, altura, edad, actividad y objetivo → porciones en palmas y puños (`worker/src/porciones.ts`).
  A Groq solo van las porciones.

**Con Vital** (service bindings, sin llaves): "La hice" deja "Hice X" en su actividad de cocinar (`worker/src/vital.ts`; si no
contesta, espera en `avisos_vital` y se reintenta al abrir) y de allá vienen los pasos. Vital lee lo comido por día de la clase
`Dias` (`worker/src/index.ts`) para su balance. En Vital no se crean registros por comer ni por tomar agua.

Claro u oscuro según el celular.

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
cd worker && pnpm e2e            # Chrome real + Worker y D1 locales; solo Groq y las fotos son falsos
```

## Desplegar (desde worker/, con `wrangler login`)

Las migraciones van antes que el código. Vianda va antes que Vital: Vital usa su clase `Dias`.

```sh
pnpm exec wrangler d1 create vianda          # la primera vez: copia el database_id a wrangler.jsonc
pnpm migrate:remote
pnpm run deploy
pnpm exec wrangler secret put SYNC_TOKEN     # una llave larga y aleatoria: openssl rand -hex 32
pnpm exec wrangler secret put GROQ_API_KEY
```
