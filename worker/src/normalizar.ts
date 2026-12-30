/** Minúsculas, sin acentos ni signos ni "de": "Crema de cacahuate" = "crema cacahuate". */
export const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/ de (?=\S)/g, ' ')
    .trim()
