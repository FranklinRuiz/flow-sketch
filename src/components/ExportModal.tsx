import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useEditor } from '../context/EditorContext.tsx'
import { loopInfo } from '../utils/timing.ts'
import {
  exportAnimation, outputSize, supportedVideoFormats, FORMAT_LABELS, type ExportFormat,
} from '../utils/animationExport.ts'

type Status = 'idle' | 'exporting' | 'error'

const fmtSeconds = (ms: number): string => (ms / 1000).toFixed(2).replace(/\.?0+$/, '')

/** App lo monta al abrirlo y lo desmonta al cerrarlo: cada apertura empieza de cero. */
export default function ExportModal(): React.ReactElement {
  const { exportFormat, closeExportModal, currentRootRef, showAlert, fileBaseName } = useEditor()
  const dialogRef = useRef<HTMLDialogElement>(null)

  const loop = useMemo(() => {
    const root = currentRootRef.current
    if (!root) return { durationMs: 2000, hasAnimation: false, seamless: true }
    return loopInfo(root)
  }, [currentRootRef])

  const [format,      setFormat]      = useState<ExportFormat>(exportFormat)
  const [videoOk,     setVideoOk]     = useState<ExportFormat[]>([])
  const [videoChecked, setVideoChecked] = useState(false)
  const [durationS,   setDurationS]   = useState('2')
  const [fps,         setFps]         = useState('20')
  const [scale,       setScale]       = useState('2')
  const [transparent, setTransparent] = useState(false)
  const [status,      setStatus]      = useState<Status>('idle')
  const [progress,    setProgress]    = useState(0)
  const [error,       setError]       = useState<string | null>(null)

  const scaleNum = Number.parseFloat(scale) || 0

  // Duración sugerida: un bucle para GIF; para video, los bucles que entren en ~4 s.
  useEffect(() => {
    const loops = format === 'gif' ? 1 : Math.max(1, Math.ceil(4000 / loop.durationMs))
    setDurationS(fmtSeconds(loop.durationMs * loops))
  }, [format, loop.durationMs])

  useEffect(() => {
    const root = currentRootRef.current
    if (!root || scaleNum <= 0) return
    const { width, height } = outputSize(root, scaleNum, 'mp4')
    let alive = true
    setVideoChecked(false)
    void supportedVideoFormats(width, height).then(f => { if (alive) { setVideoOk(f); setVideoChecked(true) } })
    return () => { alive = false }
  }, [currentRootRef, scaleNum])

  // Si el navegador no puede codificar el formato pedido, se ofrece otro que sí.
  useEffect(() => {
    if (videoChecked && format !== 'gif' && !videoOk.includes(format)) setFormat(videoOk[0] ?? 'gif')
  }, [videoChecked, videoOk, format])

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    if (!el.open) el.showModal()
    const onCancel = (e: Event): void => {
      if (status === 'exporting') { e.preventDefault(); return }
      closeExportModal()
    }
    const onClick = (e: MouseEvent): void => {
      if (e.target === el && status !== 'exporting') closeExportModal()
    }
    el.addEventListener('cancel', onCancel)
    el.addEventListener('click',  onClick)
    return () => {
      el.removeEventListener('cancel', onCancel)
      el.removeEventListener('click',  onClick)
    }
  }, [closeExportModal, status])

  const durationMs = Math.round((Number.parseFloat(durationS) || 0) * 1000)
  const fpsNum     = Math.round(Number.parseFloat(fps) || 0)
  const estFrames  = fpsNum > 0 && durationMs > 0 ? Math.max(1, Math.round((durationMs / 1000) * fpsNum)) : 0
  const formatOk   = format === 'gif' || videoOk.includes(format)
  const validInput = durationMs > 0 && fpsNum > 0 && fpsNum <= 60 && scaleNum > 0 && scaleNum <= 4 && formatOk
  const isExporting = status === 'exporting'
  const loopsInDuration = durationMs / loop.durationMs
  const cutsLoop = loop.hasAnimation && Math.abs(loopsInDuration - Math.round(loopsInDuration)) > 0.01

  const handleExport = async (): Promise<void> => {
    const root = currentRootRef.current
    if (!root || !validInput) return
    setStatus('exporting')
    setProgress(0)
    setError(null)
    try {
      const blob = await exportAnimation(root, {
        format, durationMs, fps: fpsNum, scale: scaleNum, transparent, onProgress: setProgress,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${fileBaseName}-animado.${format}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      closeExportModal()
    } catch (e) {
      const message = (e as Error).message || 'No se pudo exportar la animación.'
      setError(message)
      setStatus('error')
      showAlert(message)
    }
  }

  return (
    <dialog ref={dialogRef} className="modal-overlay">
      <div className="modal-box gif-modal-box">
        <div className="gif-modal-title">Exportar GIF o video</div>

        {!loop.hasAnimation && (
          <div className="gif-modal-warning">
            No hay animaciones en el SVG actual: se exportará una imagen fija.
          </div>
        )}
        {loop.hasAnimation && !loop.seamless && (
          <div className="gif-modal-warning">
            Las duraciones de las animaciones no coinciden en un bucle razonable: al repetirse habrá un salto.
          </div>
        )}

        <div className="gif-field gif-field--wide">
          <label htmlFor="exp-format">Formato</label>
          <select
            id="exp-format"
            className="attr-value-input"
            value={format}
            disabled={isExporting}
            onChange={e => setFormat(e.target.value as ExportFormat)}
          >
            {(Object.keys(FORMAT_LABELS) as ExportFormat[]).map(f => (
              <option key={f} value={f} disabled={f !== 'gif' && !videoOk.includes(f)}>
                {FORMAT_LABELS[f]}{f !== 'gif' && !videoOk.includes(f) ? (videoChecked ? ' — no disponible en este navegador' : ' — comprobando…') : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="gif-fields">
          <div className="gif-field">
            <label htmlFor="exp-duration">Duración (s)</label>
            <input id="exp-duration" type="number" min="0.1" max="120" step="0.1" value={durationS}
              disabled={isExporting} onChange={e => setDurationS(e.target.value)} />
          </div>
          <div className="gif-field">
            <label htmlFor="exp-fps">Cuadros/s</label>
            <input id="exp-fps" type="number" min="1" max="60" step="1" value={fps}
              disabled={isExporting} onChange={e => setFps(e.target.value)} />
          </div>
          <div className="gif-field">
            <label htmlFor="exp-scale">Escala (×)</label>
            <input id="exp-scale" type="number" min="0.5" max="4" step="0.5" value={scale}
              disabled={isExporting} onChange={e => setScale(e.target.value)} />
          </div>
        </div>

        {format === 'gif' && (
          <label className="check-row">
            <input type="checkbox" checked={transparent} disabled={isExporting}
              onChange={e => setTransparent(e.target.checked)} />
            Fondo transparente <span className="check-hint">(quita el fondo blanco de Excalidraw)</span>
          </label>
        )}

        <div className="gif-hint">
          {validInput
            ? <>
                Bucle completo: {fmtSeconds(loop.durationMs)} s · {estFrames} cuadros.
                {cutsLoop && ' La duración no es múltiplo del bucle: el final saltará.'}
                {format !== 'gif' && ' El video pesa mucho menos que el GIF y conserva todos los colores.'}
              </>
            : 'Revisa los valores: la duración debe ser mayor que 0, los cuadros por segundo entre 1 y 60, y la escala hasta 4×.'}
        </div>

        {isExporting && (
          <div className="gif-progress">
            <div className="gif-progress-bar" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
        {error && !isExporting && <div className="raw-error">{error}</div>}

        <div className="modal-actions">
          <button className="btn btn-ghost btn-small" onClick={closeExportModal} disabled={isExporting}>
            Cancelar
          </button>
          <button className="btn btn-primary btn-small" onClick={() => void handleExport()}
            disabled={!validInput || isExporting}>
            {isExporting ? `Exportando… ${Math.round(progress * 100)}%` : `Exportar ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </dialog>
  )
}
