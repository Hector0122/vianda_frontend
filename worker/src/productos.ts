export const GRUPOS = ['proteina', 'verdura', 'energia', 'extra', 'ocasional', 'hogar'] as const
export type Grupo = (typeof GRUPOS)[number]

export interface Producto {
  id: string
  nombre: string
  grupo: Grupo
  hay: boolean
}

/** Minúsculas, sin acentos ni signos ni "de": "Crema de cacahuate" = "crema cacahuate". */
export const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/ de (?=\S)/g, ' ')
    .trim()

// El orden importa: "salsa de tomate" es extra y "jabón de avena" es del hogar.
const PISTAS: [Grupo, RegExp][] = [
  ['hogar', /\b(jabon|shampoo|champu|detergente|cloro|suavizante|papel|servilletas?|desodorante|pasta dental|cepillo|fabuloso|bolsas?|esponjas?|rastrillos?)\b/],
  ['ocasional', /\b(maruchan|sopa instantanea|jamon|salchichas?|chorizo|tocino|refresco|coca|galletas?|papitas|sabritas|totopos|mermelada|chocolates?|helado|dulces?|nuggets|pizza|cerveza|sobrecitos?|jugo|pan dulce)\b/],
  ['extra', /\b(salsa|crema|mayonesa|mostaza|catsup|aceite|sal|pimienta|especias|consome|vinagre|cafe|te|agua|leche|queso (oaxaca|manchego|amarillo|quesadillas)|mantequilla|miel|azucar)\b/],
  ['proteina', /\b(huevos?|pollo|pechugas?|atun|sardinas?|frijol(es)?|lentejas?|garbanzos?|carne|bistec|res|cerdo|pescado|salmon|camaron(es)?|tilapia|filetes?|milanesas?|molida|chuletas?|arrachera|pavo|queso fresco|queso panela|requeson|yogur|yogurt|tofu|soya)\b/],
  ['verdura', /\b(lechuga|jitomates?|tomates?|cebollas?|zanahorias?|calabacitas?|brocoli|espinacas?|nopal(es)?|pepinos?|chiles?|pimientos?|champinon(es)?|coliflor|repollo|col|ejotes?|chayotes?|verduras?|ensalada|aguacates?|limon(es)?|manzanas?|platanos?|naranjas?|mandarinas?|papayas?|fresas?|uvas?|pinas?|mangos?|sandia|melon|peras?|guayabas?|duraznos?|kiwis?|moras|arandanos|jicamas?|betabel(es)?|apio|chicharos?|acelgas?|frutas?)\b/],
  ['energia', /\b(arroz|tortillas?|pan|bolillos?|pasta|espagueti|papas?|camotes?|avena|elotes?|tostadas?|cereal|quinoa)\b/],
]

/** Grupo propuesto para un producto nuevo; la persona lo corrige en la Despensa si no atina. */
export const adivinarGrupo = (nombre: string): Grupo => PISTAS.find(([, r]) => r.test(normalizar(nombre)))?.[0] ?? 'extra'

type Fila = Omit<Producto, 'hay'> & { hay: number }
const deFila = (f: Fila): Producto => ({ ...f, hay: !!f.hay })

export async function listarProductos(db: D1Database): Promise<Producto[]> {
  const { results } = await db.prepare('SELECT id, nombre, grupo, hay FROM productos ORDER BY clave').all<Fila>()
  return results.map(deFila)
}

/** Agrega a la lista del mandado. Si ya existe (aunque sea con otro acento), lo regresa a "falta". */
export async function agregarProducto(db: D1Database, nombre: string): Promise<Producto> {
  const f = await db
    .prepare(
      `INSERT INTO productos (id, nombre, clave, grupo, hay) VALUES (?, ?, ?, ?, 0)
       ON CONFLICT (clave) DO UPDATE SET hay = 0 RETURNING id, nombre, grupo, hay`,
    )
    .bind(crypto.randomUUID(), nombre, normalizar(nombre), adivinarGrupo(nombre))
    .first<Fila>()
  return deFila(f!)
}

/** false si no existe. */
export async function cambiarProducto(db: D1Database, id: string, cambio: { hay?: boolean; grupo?: Grupo }): Promise<boolean> {
  const r = await db
    .prepare('UPDATE productos SET hay = COALESCE(?, hay), grupo = COALESCE(?, grupo) WHERE id = ?')
    .bind(cambio.hay === undefined ? null : Number(cambio.hay), cambio.grupo ?? null, id)
    .run()
  return r.meta.changes > 0
}
