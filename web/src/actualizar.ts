// La app abre con la copia guardada y el service worker baja la versión nueva por detrás.
// Aquí se busca al volver a la ventana y se recarga sola, salvo que se pierda algo a medias.

/** Hay algo escrito sin guardar, una consulta en curso, una receta abierta o algo a medio anotar. */
const ocupada = () =>
  !!document.querySelector('.cargando, .receta details[open], .receta button:disabled, .anotando') ||
  [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-tocado]')].some((e) => e.value)

export function actualizarSola() {
  const sw = navigator.serviceWorker
  if (!sw) return
  let instalada = !!sw.controller // la primera instalación también avisa, y no es una versión nueva
  let pendiente = false
  const recargar = () => {
    if (pendiente && !ocupada()) location.reload()
  }
  const alVolver = () => {
    recargar()
    if (document.visibilityState === 'visible') void sw.getRegistration().then((r) => r?.update()).catch(() => {}) // sin señal: será a la próxima
  }
  sw.addEventListener('controllerchange', () => {
    pendiente = instalada
    instalada = true
    recargar()
  })
  document.addEventListener('input', (e) => (e.target as HTMLElement).setAttribute('data-tocado', ''))
  window.addEventListener('focus', alVolver)
  document.addEventListener('visibilitychange', alVolver)
}
