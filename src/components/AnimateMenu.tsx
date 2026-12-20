import React, { useEffect, useRef, useState } from 'react'
import { useEditor } from '../context/EditorContext.tsx'
import { DEFAULT_ANIM_OPTIONS, findArrowShafts, type AnimOptions } from '../utils/arrowUtils.ts'
import AnimOptionsFields from './AnimOptionsFields.tsx'

/** Botón "Animar flechas" con un panel de opciones desplegable. */
export default function AnimateMenu(): React.ReactElement {
  const { animateAllArrows, currentRootRef, treeVersion } = useEditor()
  const [open, setOpen] = useState(false)
  const [opts, setOpts] = useState<AnimOptions>(DEFAULT_ANIM_OPTIONS)
  const [found, setFound] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const root = currentRootRef.current
    setFound(root ? findArrowShafts(root).length : 0)
  }, [open, currentRootRef, treeVersion])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const apply = (): void => {
    if (animateAllArrows(opts) > 0) setOpen(false)
  }

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button
        className={`btn btn-small btn-ghost ${open ? 'btn-ghost--active' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        title="Puntea y anima el trazo de todas las flechas (las puntas quedan sólidas)"
      >
        <svg width="11" height="11" viewBox="0 0 13 13" fill="none">
          <path d="M1.5 6.5h7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2 2"/>
          <path d="M8 3.5l3 3-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        Animar flechas
        <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
          <path d="M1.5 3l2.5 2.5L6.5 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      {open && (
        <div className="menu-panel" role="dialog" aria-label="Opciones de animación">
          <AnimOptionsFields value={opts} onChange={setOpts} withSequence />
          <button className="btn btn-primary btn-small menu-apply" onClick={apply} disabled={found === 0}>
            {found === 0 ? 'No hay flechas detectadas' : `Animar ${found} ${found === 1 ? 'flecha' : 'flechas'}`}
          </button>
        </div>
      )}
    </div>
  )
}
