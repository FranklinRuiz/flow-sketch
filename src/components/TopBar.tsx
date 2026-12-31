import React, { useEffect, useRef, useState } from 'react'
import { useEditor } from '../context/EditorContext.tsx'

function BrandIcon(): React.ReactElement {
  return (
    <div className="brand-icon">
      <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
        <rect x="1" y="1" width="4" height="4" rx="1" stroke="#4f8cf0" strokeWidth="1.2"/>
        <rect x="8" y="1" width="4" height="4" rx="1" stroke="#888890" strokeWidth="1.2"/>
        <rect x="1" y="8" width="4" height="4" rx="1" stroke="#888890" strokeWidth="1.2"/>
        <rect x="8" y="8" width="4" height="4" rx="1" stroke="#4f8cf0" strokeWidth="1.2"/>
      </svg>
    </div>
  )
}

/** Un solo lugar para llevarse el resultado, sea cual sea el formato. */
function ExportMenu(): React.ReactElement {
  const { downloadSVG, openExportModal } = useEditor()
  const [open, setOpen] = useState(false)
  const wrapRef    = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    // En captura: Escape cierra el menú sin quitar además la selección del dibujo.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const items = [
    { title: 'SVG animado', desc: 'Nítido a cualquier tamaño. Para web y GitHub.', run: downloadSVG },
    { title: 'GIF',         desc: 'Se ve en todas partes, también en chats.',      run: () => openExportModal('gif') },
    { title: 'Video',       desc: 'MP4 o WebM. Para presentaciones y redes.',      run: () => openExportModal('mp4') },
  ]

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button ref={triggerRef} className="btn btn-primary" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        Exportar
        <svg width="9" height="9" viewBox="0 0 8 8" fill="none" aria-hidden="true">
          <path d="M1.5 3l2.5 2.5L6.5 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      {open && (
        <div className="menu-panel">
          {items.map(it => (
            <button key={it.title} type="button" className="menu-item" onClick={() => { setOpen(false); it.run() }}>
              <span className="menu-item-title">{it.title}</span>
              <span className="menu-item-desc">{it.desc}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function TopBar(): React.ReactElement {
  const {
    loadSVGString, showConfirm, resetToDefault, undo, redo, canUndo, canRedo, fileBaseName,
  } = useEditor()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    if (!file) return
    void file.text().then(text => loadSVGString(text, file.name))
    e.target.value = ''
  }

  const handleReset = (): void => {
    showConfirm(
      '¿Reemplazar el dibujo actual por el de ejemplo? No se puede deshacer.',
      resetToDefault,
    )
  }

  return (
    <header className="topbar">
      <div className="brand">
        <BrandIcon />
        <div className="brand-text">
          <span className="brand-title">flow-sketch</span>
          <span className="brand-sub" title={`${fileBaseName}.svg`}>{fileBaseName}.svg</span>
        </div>
      </div>

      <div className="actions">
        <button className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
            <path d="M7 9.5V2M7 2L4 5M7 2l3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M2 9.5v1.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Abrir
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".svg,image/svg+xml"
          aria-hidden="true"
          tabIndex={-1}
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <button className="btn btn-ghost" onClick={handleReset}>
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
            <path d="M3 2h5l3 3v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
            <path d="M7 6.5v4M5 8.5h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
          Ejemplo
        </button>
        <div className="topbar-sep" />
        <button className="btn btn-ghost btn-icon" onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl+Z)" aria-label="Deshacer">
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
            <path d="M4.5 3.5 2 6l2.5 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M2.5 6h6a3 3 0 0 1 0 6H7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
        </button>
        <button className="btn btn-ghost btn-icon" onClick={redo} disabled={!canRedo} title="Rehacer (Ctrl+Y)" aria-label="Rehacer">
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
            <path d="M9.5 3.5 12 6 9.5 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M11.5 6h-6a3 3 0 0 0 0 6H7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
        </button>
        <div className="topbar-sep" />
        <ExportMenu />
      </div>
    </header>
  )
}
