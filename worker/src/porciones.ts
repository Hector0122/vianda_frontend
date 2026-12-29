export const ACTIVIDADES = ['poca', 'media', 'mucha'] as const
export const OBJETIVOS = ['mejor', 'bajar', 'musculo'] as const

export interface Perfil {
  peso: number // kg
  altura: number // cm
  edad: number
  actividad: (typeof ACTIVIDADES)[number]
  objetivo: (typeof OBJETIVOS)[number]
}

/** Por comida, con la mano: sin gramos ni calorías a la vista. */
export interface Porciones {
  palmas: number // proteína: una palma ≈ 100 g de pollo cocido ≈ 25 g de proteína
  punos: number // energía: un puño ≈ una taza de arroz cocido ≈ 45 g de carbohidrato
}

const entre = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const aMedios = (n: number) => Math.round(n * 2) / 2

/** Estimación general para adultos sanos, tres comidas al día. Sin perfil: una palma y un puño. */
export function porciones(p: Perfil | null): Porciones {
  if (!p) return { palmas: 1, punos: 1 }
  const m2 = (p.altura / 100) ** 2
  // Con peso muy bajo no se recorta comida aunque el objetivo diga "bajar".
  const objetivo = p.objetivo === 'bajar' && p.peso / m2 < 18.5 ? 'mejor' : p.objetivo

  // Arriba de IMC 25 la proteína va con un peso ajustado; si no, saldría de más.
  const tope = 25 * m2
  const pesoRef = p.peso > tope ? tope + (p.peso - tope) * 0.25 : p.peso
  const proteina = pesoRef * (objetivo === 'mejor' ? 1.2 : 1.6)

  // Mifflin-St Jeor con el punto medio entre hombre (+5) y mujer (−161): la diferencia
  // es menor a medio puño por comida, así que no hace falta preguntar el sexo.
  const basal = 10 * p.peso + 6.25 * p.altura - 5 * p.edad - 78
  const gasto = basal * { poca: 1.4, media: 1.6, mucha: 1.8 }[p.actividad]
  const energia = gasto * { mejor: 1, bajar: 0.85, musculo: 1.1 }[objetivo]

  return {
    palmas: entre(aMedios(proteina / 3 / 25), 1, 2),
    // 30 % de la energía en arroz, tortillas o pan; el resto viene de lo demás.
    punos: entre(aMedios((energia * 0.3) / 4 / 3 / 45), 0.5, 2.5),
  }
}
