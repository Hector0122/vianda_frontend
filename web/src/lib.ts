import type { Grupo, Producto, Receta } from './types'

export const GRUPOS: { key: Grupo; label: string }[] = [
  { key: 'proteina', label: 'Proteína' },
  { key: 'verdura', label: 'Verdura y fruta' },
  { key: 'energia', label: 'Energía' },
  { key: 'extra', label: 'Extras' },
  { key: 'ocasional', label: 'De vez en cuando' },
  { key: 'hogar', label: 'Hogar' },
]

/** Igual que en ../worker/src/productos.ts: "Crema de cacahuate" = "crema cacahuate". */
export const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/ de (?=\S)/g, ' ')
    .trim()

// El primero que coincide gana: "crema cacahuate" es cacahuate, no crema.
const DIBUJOS = Object.entries({
  '🥜': 'cacahuate|nuez|almendra',
  '🥫': 'lata|atun|sardina|catsup|consome',
  '🍜': 'maruchan|sopa|pasta|espagueti|fideo',
  '🧃': 'sobrecito|jugo',
  '🥚': 'huevo',
  '🍗': 'pollo|pechuga|pavo|alita|muslo',
  '🐟': 'pescado|salmon|tilapia|filete',
  '🦐': 'camaron',
  '🥩': 'carne|bistec|res|cerdo|puerco|chuleta|molida|arrachera|milanesa',
  '🥓': 'jamon|tocino',
  '🌭': 'salchicha|chorizo',
  '🫘': 'frijol|lenteja|garbanzo',
  '🧀': 'queso|requeson',
  '🍓': 'mermelada|fresa',
  '🌶️': 'salsa|chile|jalapeno',
  '🥣': 'mayonesa|crema|yogur|yogurt|avena|cereal|mostaza',
  '🥛': 'leche',
  '🧈': 'mantequilla|margarina',
  '🥬': 'lechuga|espinaca|repollo|col|acelga|nopal|apio',
  '🌿': 'cilantro|perejil|epazote|oregano|especia',
  '🍅': 'tomate|jitomate',
  '🧅': 'cebolla',
  '🧄': 'ajo',
  '🍋': 'limon',
  '🥕': 'zanahoria|verdura',
  '🥦': 'brocoli|coliflor',
  '🥒': 'pepino|calabacita|calabaza',
  '🥑': 'aguacate|guacamole',
  '🫑': 'pimiento',
  '🍄': 'champinon|hongo',
  '🌽': 'elote|totopo|maiz',
  '🍎': 'manzana',
  '🍌': 'platano',
  '🍊': 'naranja|mandarina|toronja',
  '🍇': 'uva',
  '🍍': 'pina',
  '🥭': 'mango|papaya',
  '🍉': 'sandia',
  '🍈': 'melon|guayaba',
  '🍐': 'pera',
  '🍚': 'arroz',
  '🫓': 'tortilla|tostada',
  '🥖': 'bolillo|baguette|telera',
  '🍞': 'pan',
  '🥔': 'papa|camote',
  '🫒': 'aceite|aceituna',
  '🧂': 'sal|pimienta',
  '☕': 'cafe|te',
  '💧': 'agua',
  '🍯': 'miel',
  '🍪': 'galleta',
  '🍫': 'chocolate',
  '🥤': 'refresco|coca',
  '🧼': 'jabon|detergente|cloro|suavizante',
  '🧴': 'desodorante|shampoo|champu',
  '🧻': 'papel|servilleta',
}).map(([dibujo, palabras]) => [dibujo, new RegExp(`\\b(${palabras})(e?s)?\\b`)] as const)

const DE_GRUPO: Record<Grupo, string> = { proteina: '🍖', verdura: '🥗', energia: '🍞', extra: '🫙', ocasional: '🍿', hogar: '🧽' }

export function dibujo(nombre: string, grupo: Grupo = 'extra') {
  const n = normalizar(nombre)
  return DIBUJOS.find(([, r]) => r.test(n))?.[0] ?? DE_GRUPO[grupo]
}

// Con menos variedad que esto las recetas empiezan a repetirse.
const MINIMOS: { grupo: Grupo; min: number; texto: string; ideas: string[] }[] = [
  { grupo: 'verdura', min: 5, texto: 'Te falta verdura y fruta', ideas: ['Jitomate', 'Cebolla', 'Limón', 'Pepino', 'Zanahoria', 'Brócoli'] },
  { grupo: 'proteina', min: 2, texto: 'Te falta proteína', ideas: ['Huevo', 'Pechuga de pollo', 'Atún', 'Frijoles'] },
  { grupo: 'energia', min: 1, texto: 'Te falta arroz, tortillas o pan', ideas: ['Arroz precocido', 'Tortillas de maíz', 'Papas'] },
]

/** Grupos bajos y hasta 3 ideas que aún no están en la despensa ni en el mandado. */
export function avisos(productos: Producto[]) {
  const ya = new Set(productos.map((p) => normalizar(p.nombre)))
  return MINIMOS.filter((m) => productos.filter((p) => p.hay && p.grupo === m.grupo).length < m.min).map(({ texto, ideas }) => ({
    texto,
    ideas: ideas.filter((i) => !ya.has(normalizar(i))).slice(0, 3),
  }))
}

/** Lo de una receta, según lo que hay HOY: una guardada cambia cuando cambia la despensa. */
export function repartir(r: Receta, productos: Producto[]) {
  const porClave = new Map(productos.map((p) => [normalizar(p.nombre), p]))
  const todo = [...r.ingredientes, ...r.faltan].map((i) => ({ ...i, enLista: porClave.get(normalizar(i.producto)) }))
  return { tienes: todo.filter((i) => i.enLista?.hay), faltan: todo.filter((i) => !i.enLista?.hay) }
}

/** 0.5 → "medio puño", 1 → "1 puño", 1.5 → "1 puño y medio", 2 → "2 puños". */
export function medida(n: number, unidad: 'palma' | 'puño') {
  const medio = unidad === 'palma' ? 'media' : 'medio'
  const entero = Math.floor(n)
  if (!entero) return `${medio} ${unidad}`
  return `${entero} ${unidad}${entero > 1 ? 's' : ''}${n % 1 ? ` y ${medio}` : ''}`
}
