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
}
/** 'casa': solo con lo que hay. 'compras': pueden faltar cosas. */
export type Modo = 'casa' | 'compras'
export type RecetaGuardada = Receta & { id: string }

export interface Todo {
  productos: Producto[]
  perfil: Perfil | null
  porciones: Porciones
  recetas: RecetaGuardada[]
}
