// Lo que devuelve el Worker (../worker/src).
export type Grupo = 'proteina' | 'verdura' | 'energia' | 'extra' | 'ocasional' | 'hogar'

export interface Producto {
  id: string
  nombre: string
  grupo: Grupo
  hay: boolean
}
export type Cambio = Partial<Pick<Producto, 'hay' | 'grupo'>>

export interface Perfil {
  peso: number
  altura: number
  edad: number
  actividad: 'poca' | 'media' | 'mucha'
  objetivo: 'mejor' | 'bajar' | 'musculo'
}
export interface Porciones {
  palmas: number
  punos: number
}

export interface Receta {
  nombre: string
  minutos: number
  aparato: 'horno' | 'microondas' | 'ambos' | 'ninguno'
  ingredientes: { producto: string; cantidad: string }[]
  faltan: { producto: string; cantidad: string }[]
  pasos: string[]
  /** Cómo se ve, en inglés, para generar la foto. Las recetas viejas no la traen. */
  foto?: string
  calorias: Calorias
}
export interface Calorias {
  total: number
  detalle: { producto: string; kcal: number }[]
  /** Lo que no se pudo contar. */
  sinDato: string[]
}
/** 'casa': solo con lo que hay. 'compras': pueden faltar cosas. */
export type Modo = 'casa' | 'compras'
export type RecetaGuardada = Receta & { id: string }

/** Algo que se comió o se tomó. El id lo pone el celular, para poder anotar sin señal. */
export interface Comida {
  id: string
  fecha: string
  tipo: 'comida' | 'agua'
  nombre: string
  kcal: number
  ml: number | null
  /** "etiqueta" y "mano" son números leídos; lo demás es un estimado. */
  fuente: 'receta' | 'tabla' | 'etiqueta' | 'ia' | 'mano'
  /** El nombre de la receta, si la acaba de hacer: eso también se anota en Vital. */
  cocine: string | null
  creadaEn: string
}
/** Alrededor de cuánto comer al día, y de dónde salió. */
export interface Guia {
  kcal: number
  base: 'vital' | 'perfil'
}
/** Un producto con código. Sin `kcal100`, las calorías son `kcalUna` o las de `alimento`; si no hay ninguna, no se saben. */
export interface Marca {
  codigo: string
  nombre: string
  marca: string | null
  kcal100: number | null
  kcalUna: number | null
  /** A cuál de la tabla se parece, dicho por la persona. */
  alimento?: string
  /** La dio de alta o la completó la persona. */
  propia?: true
  unidad: 'g' | 'ml'
  porcion: number | null
  envase: number | null
}
export interface Estimado {
  cosas: { nombre: string; gramos: number; kcal: number; bebida: boolean }[]
  sinDato: string[]
}

export interface Todo {
  productos: Producto[]
  perfil: Perfil | null
  porciones: Porciones
  guia: Guia | null
  /** Los últimos 30 días. */
  comidas: Comida[]
  recetas: RecetaGuardada[]
}
