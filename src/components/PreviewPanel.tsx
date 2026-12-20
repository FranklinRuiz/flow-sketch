import React, { useEffect, useCallback, useRef, useState } from 'react'
import { useEditor } from '../context/EditorContext.tsx'
import { pickElementNear } from '../utils/svgUtils.ts'
import { loopInfo } from '../utils/timing.ts'
import AnimateMenu from './AnimateMenu.tsx'

// ─── Reproducción ────────────────────────────────────────────────────────────

/** Reproducir / pausar y recorrer el bucle de animación para revisarlo antes de exportar. */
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
    setLoop(loopInfo(root))
    if (root !== lastRoot.current) {
      lastRoot.current = root
      setPlaying(true)
    } else if (!playing) {
      (root as SVGSVGElement).pauseAnimations?.()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeVersion])

  const loopS = loop.durationMs / 1000

  useEffect(() => {
    if (!playing) return
    let id = 0
    const tick = (): void => {
      const s = svg()
      if (s) setTime(s.getCurrentTime() % loopS)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, loopS])

  if (!loop.hasAnimation) return null

  const toggle = (): void => {
    const s = svg()
    if (!s) return
    if (playing) s.pauseAnimations()
    else s.unpauseAnimations()
    setPlaying(!playing)
  }

  const scrub = (value: number): void => {
    const s = svg()
    if (!s) return
    s.pauseAnimations()
    s.setCurrentTime(value)
    setPlaying(false)
    setTime(value)
  }

  return (
    <div className="playback-bar">
      <button className="zoom-btn playback-btn" onClick={toggle} title={playing ? 'Pausar' : 'Reproducir'}
        aria-label={playing ? 'Pausar animación' : 'Reproducir animación'}>
        {playing
          ? <svg width="12" height="12" viewBox="0 0 12 12"><rect x="2.5" y="2" width="2.5" height="8" rx=".6" fill="currentColor"/><rect x="7" y="2" width="2.5" height="8" rx=".6" fill="currentColor"/></svg>
          : <svg width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.8v8.4L10 6z" fill="currentColor"/></svg>}
      </button>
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
      {!loop.seamless && <span className="playback-warn" title="Las duraciones no tienen un múltiplo común razonable">bucle con salto</span>}
    </div>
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
    highlightStyle,
    zoomIn,
    zoomOut,
    fitZoom,
    removeAllAnimations,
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
    if (el?.nodeType === 1) selectNode(el)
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
      <div className="preview-toolbar">
        <div className="zoom-group">
          <button className="zoom-btn" onClick={zoomOut} title="Reducir zoom">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
          </button>
          <span className="zoom-label">{zoomDisplay}</span>
          <button className="zoom-btn" onClick={zoomIn}  title="Aumentar zoom">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 2.5v7M2.5 6h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
          </button>
        </div>
        <div className="toolbar-sep" />
        <button className="btn btn-small btn-ghost" onClick={fitZoom}>
          <svg width="11" height="11" viewBox="0 0 13 13" fill="none">
            <path d="M1.5 4.5v-3h3M11.5 4.5v-3h-3M1.5 8.5v3h3M11.5 8.5v3h-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Ajustar
        </button>
        <div className="toolbar-sep" />
        <AnimateMenu />
        <button className="btn btn-small btn-ghost" onClick={removeAllAnimations} title="Quita todas las animaciones de flechas">
          Quitar animaciones
        </button>
        <span className="hint">
          <svg width="10.5" height="10.5" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.2"/><path d="M6 5.3v3M6 3.7v.1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>
          <span className="hint-text">Clic sobre el dibujo para seleccionar · Ctrl+V pega un SVG</span>
        </span>
      </div>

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
        {highlightStyle && (
          <div
            className="highlight-box"
            style={{
              left:   highlightStyle.left,
              top:    highlightStyle.top,
              width:  highlightStyle.width,
              height: highlightStyle.height,
            }}
          />
        )}
      </div>
      <PlaybackBar />
    </section>
  )
}
