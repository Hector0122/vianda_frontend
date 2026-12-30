// "½ taza", "2 palmas", "1 pieza grande", "medio plato", "al gusto" → gramos.
import { gramosDe, type Alimento, type Medida } from './alimentos'

const FRACCIONES: Record<string, string> = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8' }
const PALABRAS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, medio: 0.5, media: 0.5, cuarto: 0.25 }

const limpiar = (s: string) =>
  s
    .toLowerCase()
    .replace(/[½⅓⅔¼¾⅛]/g, (f) => ` ${FRACCIONES[f]}`)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\p{Pd}/gu, '-')
    .replace(/\s+/g, ' ')
    .trim()

const N = String.raw`(?:\d+ \d+/\d+|\d+/\d+|\d+(?:\.\d+)?)`
const valor = (s: string) => s.split(' ').reduce((suma, p) => suma + (p.includes('/') ? Number(p.split('/')[0]) / Number(p.split('/')[1]) : Number(p)), 0)

/** Cuántos dice al principio, y lo que sigue. De "2-3" es la mitad del camino. null si no hay número. */
function numero(s: string): { n: number; resto: string } | null {
  const m = new RegExp(`^(${N})(?: ?(?:-|a|o) ?(${N}))?\\s*(.*)$`).exec(s)
  if (m) {
    const uno = valor(m[1])
    let n = m[2] ? (uno + valor(m[2])) / 2 : uno
    let resto = m[3]
    // "1 y media tazas"
    const y = /^y (media|medio|cuarto|1\/2|1\/4)\b\s*(.*)$/.exec(resto)
    if (y) [n, resto] = [n + (PALABRAS[y[1]] ?? valor(y[1])), y[2]]
    // "2 tazas y media" se arregla abajo, ya sin la unidad
    return Number.isFinite(n) && n > 0 ? { n, resto } : null
  }
  const [primera, ...otras] = s.split(' ')
  return PALABRAS[primera] ? { n: PALABRAS[primera], resto: otras.join(' ') } : null
}

const UNIDADES: [RegExp, Medida][] = [
  [/^(tazas?|tzas?)\b/, 'taza'],
  [/^(cucharaditas?|cditas?|cdtas?|cdita)\b/, 'cucharadita'],
  [/^(cucharadas?|cdas?|cucharas?)\b/, 'cucharada'],
  [/^(rebanadas?|rodajas?|lonchas?|laminas?)\b/, 'rebanada'],
  [/^(piezas?|pzas?|pz|filetes?|unidad(es)?|bolitas?)\b/, 'pieza'],
  [/^(latas?)\b/, 'lata'],
  [/^(botellas?)\b/, 'botella'],
  [/^(vasos?)\b/, 'vaso'],
  [/^(sobres?|sobrecitos?|paquetes?|bolsas?|bolsitas?)\b/, 'bolsa'],
  [/^(palmas?)\b/, 'palma'],
  [/^(hojas?)\b/, 'hoja'],
  [/^(dientes?)\b/, 'diente'],
]
// Un puño es más o menos una taza (src/porciones.ts); medio plato de verdura, también.
const EN_TAZAS: [RegExp, number][] = [
  [/^(punos?)\b/, 1],
  [/^(platos?)\b/, 2],
  [/^(punados?|manojos?)\b/, 0.5],
]
const PESOS: [RegExp, number][] = [
  [/^(kg|kilos?|kilogramos?)\b/, 1000],
  [/^(g|gr|grs|gramos?)\b/, 1],
  [/^(ml|mililitros?)\b/, 1],
  [/^(l|lt|lts|litros?)\b/, 1000],
]
const PIZCA = /\b(pizcas?|gotas|un toque)\b/
const AL_GUSTO = /\b(al gusto|lo necesario|opcional|poquit[oa])\b/

/**
 * Gramos de esa cantidad, o null si no se entiende para ese alimento.
 * `crudo`: en una receta, los gramos de carne son antes de cocinarla.
 */
export function gramos(cantidad: string, x: Alimento, { crudo = false } = {}): number | null {
  const s = limpiar(cantidad).replace(/^(aprox\.?|aproximadamente|unos|unas|como|cerca de) /, '')
  if (/^(chorrito|chorro)|^un (chorrito|chorro)/.test(s)) return gramosDe(x, 'cucharadita')
  if (!/\d/.test(s)) {
    if (PIZCA.test(s)) return x.kcal > 150 ? gramosDe(x, 'cucharadita') : 0
    // Sal, limón o salsa al gusto casi no suman; aceite, crema o queso sí: una cucharada. De lo demás no se sabe.
    if (AL_GUSTO.test(s)) return x.kcal <= 60 ? 0 : x.carne ? null : gramosDe(x, 'cucharada')
  }
  const leido = numero(s)
  // "taza" a secas es una.
  const { n, resto } = leido ?? { n: 1, resto: s }
  const u = resto.replace(/^de /, '')

  for (const [r, g] of PESOS) if (leido && r.test(u)) return n * g * (x.carne && crudo ? 0.75 : 1)
  // "1 lata (140 g)": lo que dice entre paréntesis es más exacto, salvo que cuente varias.
  const total = (g: number | null) => {
    if (g === null) return null
    const extra = /^\S+ y (media|medio)\b/.test(u) ? 0.5 : 0
    return (n + extra) * g
  }
  for (const [r, tazas] of EN_TAZAS)
    if (r.test(u)) {
      const taza = gramosDe(x, 'taza')
      return taza === null ? null : total(taza * tazas)
    }
  for (const [r, medida] of UNIDADES) if (r.test(u)) return total(gramosDe(x, medida) ?? (medida === 'pieza' || medida === 'rebanada' ? null : medida === 'bolsa' ? gramosDe(x, 'pieza') : null))
  // "2", "½, picada", "1 maduro, machacado": piezas. Otra palabra ("1 molde") no se adivina.
  if (leido && (!u || /^[,(]/.test(u) || /^(grandes?|chic[oa]s?|median[oa]s?|madur[oa]s?|enter[oa]s?|picad[oa]s?|rallad[oa]s?|batid[oa]s?|cocid[oa]s?|cortad[oa]s?|en )\b/.test(u))) {
    const pieza = gramosDe(x, 'pieza')
    return pieza === null ? null : total(pieza * (/\bgrandes?\b/.test(u) ? 1.2 : /\bchic[oa]s?\b/.test(u) ? 0.75 : 1))
  }
  return null
}
