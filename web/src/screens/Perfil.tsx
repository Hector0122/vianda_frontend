import { intentar } from '../components'
import { medida } from '../lib'
import { guardarPerfil } from '../store'
import type { Perfil as Datos, Todo } from '../types'

const NUMEROS = [
  { campo: 'peso', label: 'Peso (kg)', min: 35, max: 300, step: 0.1 },
  { campo: 'altura', label: 'Altura (cm)', min: 130, max: 220, step: 1 },
  { campo: 'edad', label: 'Edad', min: 18, max: 100, step: 1 },
] as const

const OPCIONES = [
  { campo: 'actividad', label: 'Actividad', valores: { poca: 'Poca: casi no me muevo', media: 'Media: ejercicio 2 a 4 días', mucha: 'Mucha: ejercicio casi diario' } },
  { campo: 'objetivo', label: 'Objetivo', valores: { mejor: 'Solo comer mejor', bajar: 'Bajar de peso', musculo: 'Ganar músculo' } },
] as const

export function Perfil({ datos: { perfil, porciones } }: { datos: Todo }) {
  return (
    <>
      <header className="encabezado">
        <h1 className="display">Mi plato</h1>
      </header>
      <div className="plato" role="img" aria-label="Medio plato de verdura, un cuarto de proteína y un cuarto de energía">
        <span>🥬</span>
        <span>🍗</span>
        <span>🍚</span>
      </div>
      <ul className="porciones">
        <li className="g-verdura">
          <span aria-hidden="true">🥬</span>
          <div>
            <strong>Verdura</strong> medio plato
          </div>
        </li>
        <li className="g-proteina">
          <span aria-hidden="true">✋</span>
          <div>
            <strong>Proteína</strong> {medida(porciones.palmas, 'palma')} de tu mano
          </div>
        </li>
        <li className="g-energia">
          <span aria-hidden="true">✊</span>
          <div>
            <strong>Arroz, tortillas o pan</strong> {medida(porciones.punos, 'puño')}
          </div>
        </li>
      </ul>
      {/* Abierto hasta que haya datos: sin ellos las porciones son genéricas. */}
      <details className="tarjeta" open={!perfil}>
        <summary>{perfil ? 'Editar mis datos' : 'Pon tus datos para ajustar las porciones'}</summary>
      <form
        // Al llegar el perfil del servidor, los campos toman esos valores.
        key={JSON.stringify(perfil)}
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault()
          const f = Object.fromEntries(new FormData(e.currentTarget))
          void intentar(guardarPerfil({ ...f, peso: Number(f.peso), altura: Number(f.altura), edad: Number(f.edad) } as Datos), 'Porciones actualizadas')
        }}
      >
        {NUMEROS.map(({ campo, label, ...limites }) => (
          <label key={campo} className="campo">
            {label}
            <input className="entrada" type="number" inputMode="decimal" name={campo} required defaultValue={perfil?.[campo]} {...limites} />
          </label>
        ))}
        {OPCIONES.map(({ campo, label, valores }) => (
          <label key={campo} className="campo">
            {label}
            <select className="entrada" name={campo} defaultValue={perfil?.[campo]}>
              {Object.entries(valores).map(([v, texto]) => (
                <option key={v} value={v}>
                  {texto}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button type="submit" className="boton primario">
          Guardar
        </button>
        <p className="pista">Son porciones generales para adultos sanos. Con diabetes, embarazo u otra condición, consulta a un nutriólogo.</p>
      </form>
      </details>
    </>
  )
}
