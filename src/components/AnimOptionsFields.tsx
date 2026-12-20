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

export default function AnimOptionsFields({ value, onChange, withSequence = false }: Props): React.ReactElement {
  const styleId = useId()
  const speedId = useId()
  const set = <K extends keyof AnimOptions>(key: K, v: AnimOptions[K]): void => onChange({ ...value, [key]: v })

  return (
    <div className="anim-options">
      <div className="anim-options-row">
        <div className="anim-field">
          <label htmlFor={styleId}>Estilo</label>
          <select id={styleId} className="attr-value-input" value={value.style}
            onChange={e => set('style', e.target.value as AnimStyle)}>
            {(Object.keys(STYLE_LABELS) as AnimStyle[]).map(s => <option key={s} value={s}>{STYLE_LABELS[s]}</option>)}
          </select>
        </div>
        <div className="anim-field">
          <label htmlFor={speedId}>Velocidad</label>
          <select id={speedId} className="attr-value-input" value={value.speed}
            onChange={e => set('speed', e.target.value as AnimSpeed)}>
            {(Object.keys(SPEED_LABELS) as AnimSpeed[]).map(s => <option key={s} value={s}>{SPEED_LABELS[s]}</option>)}
          </select>
        </div>
      </div>
      <div className="anim-options-hint">{STYLE_HINTS[value.style]}</div>
      <label className="check-row">
        <input type="checkbox" checked={value.reverse} onChange={e => set('reverse', e.target.checked)} />
        Invertir sentido
      </label>
      {withSequence && (
        <label className={`check-row ${value.style === 'march' ? 'check-row--off' : ''}`}>
          <input type="checkbox" checked={value.sequence && value.style !== 'march'} disabled={value.style === 'march'}
            onChange={e => set('sequence', e.target.checked)} />
          En secuencia, de izquierda a derecha
          {value.style === 'march' && <span className="check-hint">(trazado o punto)</span>}
        </label>
      )}
    </div>
  )
}
