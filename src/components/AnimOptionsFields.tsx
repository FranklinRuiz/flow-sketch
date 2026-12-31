import React, { useId } from 'react'
import {
  STYLE_LABELS, SPEED_LABELS, type AnimOptions, type AnimStyle, type AnimSpeed,
} from '../utils/arrowUtils.ts'

interface Props {
  readonly value:    AnimOptions
  readonly onChange: (next: AnimOptions) => void
  /** Mostrar la opción de secuencia (solo tiene sentido para varias flechas). */
  readonly withSequence?: boolean
}

const STYLE_HINTS: Record<AnimStyle, string> = {
  march: 'Guiones que avanzan sin parar.',
  draw:  'La línea se dibuja desde el inicio.',
  dot:   'Un punto recorre la línea, como un mensaje que viaja.',
}

interface SegmentedProps<T extends string> {
  readonly legend:   string
  readonly labels:   Record<T, string>
  readonly value:    T
  readonly onChange: (v: T) => void
}

/** Opciones excluyentes a la vista. Son radios nativos: se recorren con las flechas del teclado. */
function Segmented<T extends string>({ legend, labels, value, onChange }: SegmentedProps<T>): React.ReactElement {
  const name = useId()
  return (
    <fieldset className="seg-field">
      <legend className="field-label">{legend}</legend>
      <div className="seg">
        {(Object.keys(labels) as T[]).map(k => (
          <label key={k} className={`seg-item ${k === value ? 'seg-item--on' : ''}`}>
            <input type="radio" className="sr-only" name={name} checked={k === value} onChange={() => onChange(k)} />
            {labels[k]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default function AnimOptionsFields({ value, onChange, withSequence = false }: Props): React.ReactElement {
  const set = <K extends keyof AnimOptions>(key: K, v: AnimOptions[K]): void => onChange({ ...value, [key]: v })
  const noSequence = value.style === 'march'

  return (
    <div className="anim-options">
      <Segmented<AnimStyle> legend="Estilo" labels={STYLE_LABELS} value={value.style} onChange={v => set('style', v)} />
      <p className="help-text">{STYLE_HINTS[value.style]}</p>
      <Segmented<AnimSpeed> legend="Velocidad" labels={SPEED_LABELS} value={value.speed} onChange={v => set('speed', v)} />
      <label className="check-row">
        <input type="checkbox" checked={value.reverse} onChange={e => set('reverse', e.target.checked)} />
        Invertir sentido
      </label>
      {withSequence && (
        <label className={`check-row ${noSequence ? 'check-row--off' : ''}`}>
          <input type="checkbox" checked={value.sequence && !noSequence} disabled={noSequence}
            onChange={e => set('sequence', e.target.checked)} />
          <span>
            Una tras otra, de izquierda a derecha
            {noSequence && <span className="check-hint"> (con trazado o punto)</span>}
          </span>
        </label>
      )}
    </div>
  )
}
