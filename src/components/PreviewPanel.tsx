import React, { useEffect, useCallback, useRef, useState } from 'react'
import { useEditor } from '../context/EditorContext.tsx'
import { arrowShaftOf } from '../utils/arrowUtils.ts'
import { pickElementNear } from '../utils/svgUtils.ts'
import { loopInfo } from '../utils/timing.ts'

// ─── Reproducción ────────────────────────────────────────────────────────────

/**
 * Reproducir / pausar el bucle de animación. La línea de tiempo solo aparece en
 * pausa: con bucles cortos (0,6 s) un cursor en movimiento distrae del dibujo.
 */
function PlaybackBar(): React.ReactElement | null {
  const { currentRootRef, treeVersion } = useEditor()
  const [playing, setPlaying] = useState(true)
  const [time,    setTime]    = useState(0)
  const [loop,    setLoop]    = useState({ durationMs: 2000, hasAnimation: false, seamless: true })
  const lastRoot = useRef<Element | null>(null)

  const svg = (): SVGSVGElement | null => {
    const root = currentRootRef.current
    return root && typeof (root as SVGSVGElement).pauseAnimations === 'function' ? root as SVGSVGElement : null
  }

  // Cada documento nuevo arranca reproduciéndose; una edición conserva la pausa.
  useEffect(() => {
    const root = currentRootRef.current
    if (!root) return
    const info = loopInfo(root)
    setLoop(info)
    if (root !== lastRoot.current) {
      lastRoot.current = root
      setPlaying(true)
    } else if (!playing) {
      const s = svg()
      s?.pauseAnimations()
      setTime(s ? s.getCurrentTime() % (info.durationMs / 1000) : 0)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeVersion])

  const loopS = loop.durationMs / 1000

  if (!loop.hasAnimation) {
    return <span className="playback-status">Arrastra un SVG al lienzo o pégalo con Ctrl+V</span>
  }

  const toggle = (): void => {
    const s = svg()
    if (!s) return
    if (playing) {
      s.pauseAnimations()
      setTime(s.getCurrentTime() % loopS)
    } else {
      s.unpauseAnimations()
    }
    setPlaying(!playing)
  }

  const scrub = (value: number): void => {
    const s = svg()
    if (!s) return
    s.setCurrentTime(value)
    setTime(value)
  }

  return (
    <>
      <button className="btn btn-icon" onClick={toggle} title={playing ? 'Pausar' : 'Reproducir'}
        aria-label={playing ? 'Pausar animación' : 'Reproducir animación'}>
        {playing
          ? <svg width="12" height="12" viewBox="0 0 12 12"><rect x="2.5" y="2" width="2.5" height="8" rx=".6" fill="currentColor"/><rect x="7" y="2" width="2.5" height="8" rx=".6" fill="currentColor"/></svg>
          : <svg width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.8v8.4L10 6z" fill="currentColor"/></svg>}
      </button>
      {playing ? (
        <span className="playback-status">En bucle · {Number(loopS.toFixed(2))} s</span>
      ) : (
        <>
          <input
            className="playback-range"
            type="range"
            min={0}
            max={loopS}
            step={0.01}
            value={Math.min(time, loopS)}
            aria-label="Tiempo de la animación"
            onChange={e => scrub(Number(e.target.value))}
          />
          <span className="playback-time">{time.toFixed(2)} / {loopS.toFixed(2)} s</span>
        </>
      )}
      {!loop.seamless && <span className="playback-warn" title="Las duraciones no tienen un múltiplo común razonable">bucle con salto</span>}
    </>
  )
}

// ─── Panel ───────────────────────────────────────────────────────────────────

export default function PreviewPanel(): React.ReactElement {
  const {
    svgHostRef,
    previewViewportRef,
    loadSVGString,
    loadInitial,
    selectNode,
    clearSelection,
    updateHighlight,
    currentSelectionRef,
    zoomDisplay,
    highlight,
    zoomIn,
    zoomOut,
    fitZoom,
  } = useEditor()

  useEffect(() => {
    loadInitial()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onResize = (): void => {
      if (currentSelectionRef.current) updateHighlight(currentSelectionRef.current)
    }
    const onScroll = (): void => {
      if (currentSelectionRef.current) updateHighlight(currentSelectionRef.current)
    }
    window.addEventListener('resize', onResize)
    const vp = previewViewportRef.current
    if (vp) vp.addEventListener('scroll', onScroll)
    return () => {
      window.removeEventListener('resize', onResize)
      if (vp) vp.removeEventListener('scroll', onScroll)
    }
  }, [currentSelectionRef, previewViewportRef, updateHighlight])

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>): void => e.preventDefault()

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    void file.text().then(text => loadSVGString(text, file.name))
  }

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation()
    const host = svgHostRef.current
    if (!host) return
    const el = pickElementNear(e.clientX, e.clientY, host)
    if (el?.nodeType === 1) selectNode(arrowShaftOf(el) ?? el)
    else clearSelection()
  }, [svgHostRef, selectNode, clearSelection])

  // Clic en el área vacía del lienzo, fuera del dibujo (el clic sobre el
  // dibujo en sí frena la propagación en handleCanvasClick, así que esto
  // solo dispara cuando el clic cae fuera de él).
  const handleViewportClick = useCallback((): void => {
    clearSelection()
  }, [clearSelection])

  const handleCanvasKey = useCallback((e: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key === 'Escape') e.currentTarget.blur()
  }, [])

  return (
    <section className="preview-panel">
      <div
        className="preview-viewport"
        ref={previewViewportRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={handleViewportClick}
      >
        <button
          type="button"
          className="preview-stage"
          ref={svgHostRef}
          aria-label="Lienzo SVG. Clic para seleccionar un elemento."
          onClick={handleCanvasClick}
          onKeyDown={handleCanvasKey}
        />
        {highlight?.kind === 'line' && (
          <svg className="highlight-line" aria-hidden="true">
            <path d={highlight.d} transform={highlight.transform} vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {highlight?.kind === 'box' && (
          <div
            className="highlight-box"
            style={{ left: highlight.left, top: highlight.top, width: highlight.width, height: highlight.height }}
          />
        )}
      </div>
      <div className="status-bar">
        <div className="playback"><PlaybackBar /></div>
        <div className="zoom-group" role="group" aria-label="Zoom">
          <button className="btn btn-ghost btn-icon" onClick={zoomOut} title="Reducir zoom" aria-label="Reducir zoom">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
          </button>
          <span className="zoom-label">{zoomDisplay}</span>
          <button className="btn btn-ghost btn-icon" onClick={zoomIn} title="Aumentar zoom" aria-label="Aumentar zoom">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 2.5v7M2.5 6h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
          </button>
          <button className="btn btn-ghost" onClick={fitZoom} title="Ver el dibujo completo">Ajustar</button>
        </div>
      </div>
    </section>
  )
}
