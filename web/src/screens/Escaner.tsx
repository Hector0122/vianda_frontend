import { useEffect, useRef, useState } from 'react'
import { leerCodigo } from '../diario'

// Lector de códigos del propio Chrome de Android: sin librerías. TypeScript todavía no lo trae.
interface Lector {
  detect(v: HTMLVideoElement): Promise<{ rawValue: string; format: string }[]>
}
const lectorDe = () => (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Lector }).BarcodeDetector

/** La cámara buscando un código de barras. Los números también se pueden escribir. */
export function Escaner({ onCodigo, onCerrar }: { onCodigo: (codigo: string) => void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [problema, setProblema] = useState(() => (lectorDe() ? '' : 'Este navegador no lee códigos con la cámara.'))
  const [viendo, setViendo] = useState(false)
  const [escrito, setEscrito] = useState('')
  const avisar = useRef(onCodigo)
  avisar.current = onCodigo
  const codigo = leerCodigo(escrito)

  useEffect(() => {
    const BarcodeDetector = lectorDe()
    if (!BarcodeDetector) return
    let vivo = true
    let camara: MediaStream | undefined
    let reloj: ReturnType<typeof setTimeout>
    void (async () => {
      try {
        const lector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
        camara = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
        if (!vivo) return camara.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = camara
        await v.play()
        setViendo(true)
        const buscar = async () => {
          const vistos = await lector.detect(v).catch(() => []) // un cuadro que no se pudo leer: el siguiente
          if (!vivo) return
          const bueno = vistos.map((c) => leerCodigo(c.rawValue, c.format)).find((c) => c)
          if (bueno) avisar.current(bueno)
          else reloj = setTimeout(() => void buscar(), 150)
        }
        void buscar()
      } catch (e) {
        if (!vivo) return
        const sinPermiso = (e as Error).name === 'NotAllowedError'
        setProblema(sinPermiso ? 'Vianda no tiene permiso de usar la cámara. Se cambia en los ajustes del sitio, en Chrome.' : 'No se pudo abrir la cámara.')
      }
    })()
    return () => {
      vivo = false
      clearTimeout(reloj)
      camara?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <section className="tarjeta anotando" aria-label="Leer un código de barras">
      {problema ? (
        <p className="tenue">{problema} Escribe los números que están debajo de las barras.</p>
      ) : (
        <div className="camara">
          <video ref={video} muted playsInline aria-label="Lo que ve la cámara" />
          <p role="status">{viendo ? 'Pon el código de barras frente a la cámara' : 'Abriendo la cámara…'}</p>
        </div>
      )}
      <form
        className="buscador"
        onSubmit={(e) => {
          e.preventDefault()
          if (codigo) onCodigo(codigo)
        }}
      >
        <input className="entrada" inputMode="numeric" placeholder="O escribe los números" aria-label="Números del código" value={escrito} maxLength={20} onChange={(e) => setEscrito(e.target.value)} />
        <button type="submit" className="boton primario" disabled={!codigo}>
          Buscar
        </button>
      </form>
      {escrito.replace(/\D/g, '').length >= 13 && !codigo && <p className="tenue">Revisa los números: algo no cuadra.</p>}
      <button type="button" className="boton chico" onClick={onCerrar}>
        Cancelar
      </button>
    </section>
  )
}
