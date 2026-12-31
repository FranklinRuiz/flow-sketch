import React, {
  createContext,
  useContext,
  useRef,
  useState,
  useCallback,
  useEffect,
  useMemo,
  type ReactNode, useReducer,
} from 'react'
import { DEFAULT_SVG, parseSVGString, serializeSVG, naturalSize, SVG_NS } from '../utils/svgUtils.ts'
import type { ExportFormat } from '../utils/animationExport.ts'
import {
  setDashAnimation,
  clearLineAnimation,
  animateLine,
  animateAllArrows as animateAllArrowsIn,
  removeAllDashAnimations,
  findArrowShafts,
  isStrokedOpenLine,
  motionPathData,
  type AnimOptions,
} from '../utils/arrowUtils.ts'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Una línea se resalta siguiendo su recorrido; el resto, con un recuadro. */
type Highlight =
  | { kind: 'box'; left: number; top: number; width: number; height: number }
  | { kind: 'line'; d: string; transform: string }

interface ModalState {
  type:    'alert' | 'confirm'
  message: string
  onYes?:  () => void
}

export interface EditorContextType {
  svgHostRef:           React.RefObject<HTMLButtonElement | null>
  previewViewportRef:   React.RefObject<HTMLDivElement | null>
  currentRootRef:       React.RefObject<Element | null>
  currentSelectionRef:  React.RefObject<Element | null>
  selectedNode:         Element | null
  zoomDisplay:          string
  highlight:            Highlight | null
  /** Trazos de las flechas del dibujo, en orden de documento. */
  arrows:               Element[]
  treeVersion:          number
  selectionVersion:     number
  modal:                ModalState | null
  closeModal:           () => void
  showAlert:            (msg: string) => void
  showConfirm:          (msg: string, onYes: () => void) => void
  /** Nombre del archivo sin extensión, para las descargas. */
  fileBaseName:         string
  loadSVGString:        (text: string, fileName?: string) => boolean
  loadInitial:          () => void
  resetToDefault:       () => void
  selectNode:           (node: Element) => void
  clearSelection:       () => void
  updateHighlight:      (node: Element) => void
  /** Vuelve a resaltar la selección (o nada), tras resaltar otra cosa al pasar el cursor. */
  resetHighlight:       () => void
  setAttrOnSelected:    (name: string, value: string) => void
  removeAttrFromSelected: (name: string) => void
  addAttrToSelected:    (name: string, value: string) => boolean
  applyRawXML:          (text: string) => { error: string | null }
  deleteSelected:       () => void
  downloadSVG:          () => void
  zoomIn:               () => void
  zoomOut:              () => void
  fitZoom:              () => void
  addDashAnimation:     (from: string, to: string, dur: string) => void
  animateSelected:      (opts: AnimOptions) => boolean
  removeDashAnimation:  () => void
  animateAllArrows:     (opts: AnimOptions) => number
  removeAllAnimations:  () => void
  undo:                 () => void
  redo:                 () => void
  canUndo:              boolean
  canRedo:              boolean
  exportModalOpen:      boolean
  exportFormat:         ExportFormat
  openExportModal:      (format: ExportFormat) => void
  closeExportModal:     () => void
}

// ─── Constantes ──────────────────────────────────────────────────────────────

const STORAGE_KEY   = 'flow-sketch:documento'
const HISTORY_LIMIT = 50
const DEFAULT_NAME  = 'diagrama'

function baseName(fileName: string): string {
  return fileName.replace(/\.svg$/i, '').trim() || DEFAULT_NAME
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  // En una casilla, opción o deslizador no se escribe: ahí Ctrl+Z debe deshacer.
  if (el instanceof HTMLInputElement && ['radio', 'checkbox', 'range'].includes(el.type)) return false
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

// ─── Context ─────────────────────────────────────────────────────────────────

const EditorContext = createContext<EditorContextType | null>(null)

export function useEditor(): EditorContextType {
  const ctx = useContext(EditorContext)
  if (!ctx) throw new Error('useEditor debe usarse dentro de <EditorProvider>')
  return ctx
}

// ─── Provider ────────────────────────────────────────────────────────────────

export function EditorProvider({ children }: { readonly children: ReactNode }): React.ReactElement {
  const [, rerender] = useReducer((x: number) => x + 1, 0)

  const svgHostRef          = useRef<HTMLButtonElement>(null)
  const previewViewportRef  = useRef<HTMLDivElement>(null)
  const currentRootRef      = useRef<Element | null>(null)
  const currentSelectionRef = useRef<Element | null>(null)
  const zoomRef             = useRef<number>(1)
  const pastRef             = useRef<string[]>([])
  const futureRef           = useRef<string[]>([])

  const [zoomDisplay,   setZoomDisplay]   = useState('100%')
  const [highlight,     setHighlight]     = useState<Highlight | null>(null)
  const [selectedNode,  setSelectedNode]  = useState<Element | null>(null)
  const [modal,         setModal]         = useState<ModalState | null>(null)
  const [treeVersion,      setTreeVersion]      = useState(0)
  const [selectionVersion, setSelectionVersion] = useState(0)
  const [exportModalOpen,  setExportModalOpen]  = useState(false)
  const [exportFormat,     setExportFormat]     = useState<ExportFormat>('gif')
  const [fileBaseName,     setFileBaseName]     = useState(DEFAULT_NAME)
  const [historyVersion,   setHistoryVersion]   = useState(0)

  // ── Modal ──────────────────────────────────────────────────────────────────
  const showAlert   = useCallback((msg: string) => setModal({ type: 'alert',   message: msg }), [])
  const showConfirm = useCallback((msg: string, onYes: () => void) => setModal({ type: 'confirm', message: msg, onYes }), [])
  const closeModal  = useCallback(() => setModal(null), [])

  // ── Highlight ──────────────────────────────────────────────────────────────
  const updateHighlight = useCallback((node: Element) => {
    const vp = previewViewportRef.current
    if (!vp) { setHighlight(null); return }
    try {
      const rect = node.getBoundingClientRect()
      if (!rect || (rect.width === 0 && rect.height === 0)) { setHighlight(null); return }
      const vpRect = vp.getBoundingClientRect()
      const d = isStrokedOpenLine(node) ? motionPathData(node) : null
      const m = d ? (node as SVGGraphicsElement).getScreenCTM() : null
      if (d && m) {
        const x = m.e - vpRect.left + vp.scrollLeft
        const y = m.f - vpRect.top  + vp.scrollTop
        setHighlight({ kind: 'line', d, transform: `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${x} ${y})` })
        return
      }
      setHighlight({
        kind:   'box',
        left:   rect.left - vpRect.left + vp.scrollLeft,
        top:    rect.top  - vpRect.top  + vp.scrollTop,
        width:  rect.width,
        height: rect.height,
      })
    } catch {
      setHighlight(null)
    }
  }, [])

  const resetHighlight = useCallback(() => {
    if (currentSelectionRef.current) updateHighlight(currentSelectionRef.current)
    else setHighlight(null)
  }, [updateHighlight])

  // ── Zoom ───────────────────────────────────────────────────────────────────
  // El tamaño del host se fija en píxeles ya escalados (naturalSize × zoom)
  // en vez de usar transform: scale() sobre el tamaño natural. Con transform,
  // algunos navegadores siguen contabilizando el tamaño SIN escalar para el
  // scroll del contenedor, dejando una barra de scroll fantasma al achicar
  // una imagen que antes no entraba. Fijar width/height reales evita eso.
  const applyZoom = useCallback(() => {
    const stage = svgHostRef.current
    const root  = currentRootRef.current
    if (stage && root) {
      const { w, h } = naturalSize(root)
      stage.style.width  = (w * zoomRef.current) + 'px'
      stage.style.height = (h * zoomRef.current) + 'px'
    }
    setZoomDisplay(Math.round(zoomRef.current * 100) + '%')
    if (currentSelectionRef.current) {
      requestAnimationFrame(() => {
        if (currentSelectionRef.current) updateHighlight(currentSelectionRef.current)
      })
    }
  }, [updateHighlight])

  const fitZoom = useCallback(() => {
    const vp   = previewViewportRef.current
    const root = currentRootRef.current
    if (!vp || !root) return
    const { w, h } = naturalSize(root)
    const availW = vp.clientWidth  - 96
    const availH = vp.clientHeight - 96
    const scale  = Math.min(availW / w, availH / h, 2)
    zoomRef.current = Math.max(0.05, Number.isFinite(scale) ? scale : 1)
    applyZoom()
  }, [applyZoom])

  const zoomIn  = useCallback(() => { zoomRef.current = Math.min(zoomRef.current + 0.15, 4);   applyZoom() }, [applyZoom])
  const zoomOut = useCallback(() => { zoomRef.current = Math.max(zoomRef.current - 0.15, 0.05); applyZoom() }, [applyZoom])

  // ── Árbol ──────────────────────────────────────────────────────────────────
  const refreshTree = useCallback(() => setTreeVersion(v => v + 1), [])

  // ── Selección ──────────────────────────────────────────────────────────────
  const selectNode = useCallback((node: Element) => {
    if (node?.nodeType !== 1) return
    currentSelectionRef.current = node
    setSelectedNode(node)
    setSelectionVersion(v => v + 1)
    updateHighlight(node)
  }, [updateHighlight])

  const clearSelection = useCallback(() => {
    currentSelectionRef.current = null
    setSelectedNode(null)
    setHighlight(null)
  }, [])

  // ── Montaje SVG ────────────────────────────────────────────────────────────
  const mountSVG = useCallback((svgEl: Element, keepZoom = false) => {
    const host = svgHostRef.current
    if (!host) return
    host.innerHTML = ''
    const imported = document.importNode(svgEl, true) as Element
    host.appendChild(imported)
    currentRootRef.current     = imported
    currentSelectionRef.current = null
    setSelectedNode(null)
    setHighlight(null)
    setTreeVersion(v => v + 1)
    requestAnimationFrame(keepZoom ? applyZoom : fitZoom)
  }, [fitZoom, applyZoom])

  // ── Historial (deshacer / rehacer) ─────────────────────────────────────────
  // Se guarda el SVG serializado antes de cada cambio. Es simple y alcanza
  // para diagramas de cientos de KB con un límite de 50 pasos.
  const resetHistory = useCallback(() => {
    pastRef.current = []
    futureRef.current = []
    setHistoryVersion(v => v + 1)
  }, [])

  const checkpoint = useCallback(() => {
    const root = currentRootRef.current
    if (!root) return
    pastRef.current.push(serializeSVG(root))
    if (pastRef.current.length > HISTORY_LIMIT) pastRef.current.shift()
    futureRef.current = []
    setHistoryVersion(v => v + 1)
  }, [])

  const restoreSnapshot = useCallback((text: string) => {
    const result = parseSVGString(text)
    if (result.ok) mountSVG(result.root, true)
  }, [mountSVG])

  const undo = useCallback(() => {
    const root = currentRootRef.current
    const prev = pastRef.current.pop()
    if (!root || prev === undefined) return
    futureRef.current.push(serializeSVG(root))
    restoreSnapshot(prev)
    setHistoryVersion(v => v + 1)
  }, [restoreSnapshot])

  const redo = useCallback(() => {
    const root = currentRootRef.current
    const next = futureRef.current.pop()
    if (!root || next === undefined) return
    pastRef.current.push(serializeSVG(root))
    restoreSnapshot(next)
    setHistoryVersion(v => v + 1)
  }, [restoreSnapshot])

  // ── Carga ──────────────────────────────────────────────────────────────────
  const loadSVGString = useCallback((text: string, fileName?: string): boolean => {
    const result = parseSVGString(text)
    if (!result.ok) { showAlert(result.error); return false }
    setFileBaseName(baseName(fileName ?? DEFAULT_NAME))
    resetHistory()
    mountSVG(result.root)
    return true
  }, [mountSVG, showAlert, resetHistory])

  const resetToDefault = useCallback(() => { loadSVGString(DEFAULT_SVG) }, [loadSVGString])

  /** Al abrir la app: el último documento guardado o, si no hay, el ejemplo. */
  const loadInitial = useCallback(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { name?: string; svg?: string } | null
      if (saved?.svg && parseSVGString(saved.svg).ok) {
        loadSVGString(saved.svg, saved.name)
        return
      }
    } catch { /* almacenamiento no disponible o dañado: se usa el ejemplo */ }
    loadSVGString(DEFAULT_SVG)
  }, [loadSVGString])

  // ── Guardado automático ────────────────────────────────────────────────────
  useEffect(() => {
    if (treeVersion === 0) return
    const id = setTimeout(() => {
      const root = currentRootRef.current
      if (!root) return
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: fileBaseName, svg: serializeSVG(root) }))
      } catch { /* sin espacio o sin permiso: se sigue sin guardar */ }
    }, 400)
    return () => clearTimeout(id)
  }, [treeVersion, fileBaseName])

  // ── Edición de atributos ───────────────────────────────────────────────────
  const afterEdit = useCallback((node: Element) => {
    refreshTree()
    updateHighlight(node)
    rerender()
  }, [refreshTree, updateHighlight])

  const setAttrOnSelected = useCallback((name: string, value: string) => {
    const node = currentSelectionRef.current
    if (!node) return
    checkpoint()
    node.setAttribute(name, value)
    afterEdit(node)
  }, [checkpoint, afterEdit])

  const removeAttrFromSelected = useCallback((name: string) => {
    const node = currentSelectionRef.current
    if (!node) return
    checkpoint()
    node.removeAttribute(name)
    afterEdit(node)
  }, [checkpoint, afterEdit])

  const addAttrToSelected = useCallback((name: string, value: string): boolean => {
    const node = currentSelectionRef.current
    if (!node) return false
    checkpoint()
    try {
      node.setAttribute(name, value)
    } catch {
      pastRef.current.pop()
      showAlert('Nombre de atributo inválido.')
      return false
    }
    afterEdit(node)
    return true
  }, [checkpoint, afterEdit, showAlert])

  // ── Animaciones ────────────────────────────────────────────────────────────
  /** Reinicia el reloj del SVG: una animación recién aplicada (p. ej. una secuencia) se ve desde el principio. */
  const restartClock = useCallback(() => {
    const root = currentRootRef.current as SVGSVGElement | null
    if (root && typeof root.setCurrentTime === 'function') root.setCurrentTime(0)
  }, [])

  const addDashAnimation = useCallback((from: string, to: string, dur: string) => {
    const node = currentSelectionRef.current
    if (!node) return
    checkpoint()
    setDashAnimation(node, from, to, dur)
    afterEdit(node)
  }, [checkpoint, afterEdit])

  const animateSelected = useCallback((opts: AnimOptions): boolean => {
    const node = currentSelectionRef.current
    if (!node) return false
    checkpoint()
    const ok = animateLine(node, opts)
    if (!ok) {
      pastRef.current.pop()
      showAlert('No se pudo medir esta línea para el estilo elegido.')
      return false
    }
    restartClock()
    afterEdit(node)
    return true
  }, [checkpoint, afterEdit, showAlert, restartClock])

  const removeDashAnimation = useCallback(() => {
    const node = currentSelectionRef.current
    if (!node) return
    checkpoint()
    clearLineAnimation(node)
    afterEdit(node)
  }, [checkpoint, afterEdit])

  const animateAllArrows = useCallback((opts: AnimOptions): number => {
    const root = currentRootRef.current
    if (!root) return 0
    checkpoint()
    const count = animateAllArrowsIn(root, opts)
    if (count === 0) {
      pastRef.current.pop()
      showAlert('No se encontraron flechas. Se buscan flechas con punta exportadas por Excalidraw y trazos con marker-start / marker-end.')
      return 0
    }
    restartClock()
    refreshTree()
    rerender()
    return count
  }, [checkpoint, refreshTree, showAlert, restartClock])

  const removeAllAnimations = useCallback(() => {
    const root = currentRootRef.current
    if (!root) return
    // Sin confirmación: se puede deshacer.
    checkpoint()
    removeAllDashAnimations(root)
    refreshTree()
    rerender()
  }, [checkpoint, refreshTree])

  // ── Aplicar XML raw ───────────────────────────────────────────────────────
  const applyRawXML = useCallback((text: string): { error: string | null } => {
    const node = currentSelectionRef.current
    const root = currentRootRef.current
    if (!node) return { error: null }
    try {
      const wrapped = `<svg xmlns="${SVG_NS}" xmlns:xlink="http://www.w3.org/1999/xlink">${text}</svg>`
      const parsed  = parseSVGString(wrapped)
      if (!parsed.ok) throw new Error('XML mal formado. Revisa que todas las etiquetas estén bien cerradas.')
      const children = Array.from(parsed.root.children)
      if (children.length !== 1) throw new Error('Debe haber exactamente un elemento en el XML.')
      checkpoint()
      const imported = document.importNode(children[0], true) as Element
      if (node === root) {
        root.replaceWith(imported)
        currentRootRef.current = imported
        applyZoom()
      } else {
        node.replaceWith(imported)
      }
      setTreeVersion(v => v + 1)
      selectNode(imported)
      return { error: null }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [selectNode, applyZoom, checkpoint])

  // ── Eliminar nodo ─────────────────────────────────────────────────────────
  const deleteSelected = useCallback(() => {
    const node = currentSelectionRef.current
    const root = currentRootRef.current
    if (!node) return
    if (node === root) { showAlert('No se puede eliminar el elemento raíz <svg>.'); return }
    showConfirm('¿Eliminar este elemento y todo su contenido?', () => {
      checkpoint()
      node.remove()
      currentSelectionRef.current = null
      setSelectedNode(null)
      setHighlight(null)
      setTreeVersion(v => v + 1)
    })
  }, [showAlert, showConfirm, checkpoint])

  // ── Descargar ─────────────────────────────────────────────────────────────
  const downloadSVG = useCallback(() => {
    const root = currentRootRef.current
    if (!root) return
    let src = serializeSVG(root)
    if (!src.startsWith('<?xml')) src = '<?xml version="1.0" standalone="no"?>\n' + src
    const blob = new Blob([src], { type: 'image/svg+xml' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `${fileBaseName}-animado.svg`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [fileBaseName])

  // ── Exportación de animación ───────────────────────────────────────────────
  const openExportModal  = useCallback((format: ExportFormat) => {
    setExportFormat(format)
    setExportModalOpen(true)
  }, [])
  const closeExportModal = useCallback(() => setExportModalOpen(false), [])

  // ── Atajos de teclado ──────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTyping(e.target) || document.querySelector('dialog[open]')) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo() }
      else if (!mod && (e.key === 'Delete' || e.key === 'Backspace') && currentSelectionRef.current) {
        e.preventDefault()
        deleteSelected()
      } else if (e.key === 'Escape' && currentSelectionRef.current) clearSelection()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, deleteSelected, clearSelection])

  // ── Pegar un SVG (Ctrl+V), p. ej. "Copiar como SVG" de Excalidraw ─────────
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      if (isTyping(e.target) || document.querySelector('dialog[open]') || !e.clipboardData) return
      const file = Array.from(e.clipboardData.files).find(f => f.type === 'image/svg+xml' || f.name.endsWith('.svg'))
      if (file) {
        e.preventDefault()
        void file.text().then(text => loadSVGString(text, file.name))
        return
      }
      const text = e.clipboardData.getData('image/svg+xml') || e.clipboardData.getData('text/plain')
      if (/<svg[\s>]/i.test(text)) {
        e.preventDefault()
        loadSVGString(text.slice(text.search(/<(\?xml|svg)/i)), 'pegado')
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [loadSVGString])

  const arrows = useMemo(
    () => (currentRootRef.current ? findArrowShafts(currentRootRef.current) : []),
    // treeVersion cambia con cada edición o documento nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [treeVersion],
  )

  const canUndo = historyVersion >= 0 && pastRef.current.length > 0
  const canRedo = historyVersion >= 0 && futureRef.current.length > 0

  // ── Valor del contexto — memoizado para evitar re-renders innecesarios ────
  const value = useMemo<EditorContextType>(() => ({
    svgHostRef,
    previewViewportRef,
    currentRootRef,
    currentSelectionRef,
    selectedNode,
    zoomDisplay,
    highlight,
    arrows,
    treeVersion,
    selectionVersion,
    modal,
    closeModal,
    showAlert,
    showConfirm,
    fileBaseName,
    loadSVGString,
    loadInitial,
    resetToDefault,
    selectNode,
    clearSelection,
    updateHighlight,
    resetHighlight,
    setAttrOnSelected,
    removeAttrFromSelected,
    addAttrToSelected,
    applyRawXML,
    deleteSelected,
    downloadSVG,
    zoomIn,
    zoomOut,
    fitZoom,
    addDashAnimation,
    animateSelected,
    removeDashAnimation,
    animateAllArrows,
    removeAllAnimations,
    undo,
    redo,
    canUndo,
    canRedo,
    exportModalOpen,
    exportFormat,
    openExportModal,
    closeExportModal,
  }), [
    selectedNode, zoomDisplay, highlight, arrows, treeVersion, selectionVersion, modal,
    closeModal, showAlert, showConfirm, fileBaseName, loadSVGString, loadInitial, resetToDefault,
    selectNode, clearSelection, updateHighlight, resetHighlight, setAttrOnSelected, removeAttrFromSelected,
    addAttrToSelected, applyRawXML, deleteSelected, downloadSVG,
    zoomIn, zoomOut, fitZoom, addDashAnimation, animateSelected, removeDashAnimation,
    animateAllArrows, removeAllAnimations, undo, redo, canUndo, canRedo,
    exportModalOpen, exportFormat, openExportModal, closeExportModal,
  ])

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>
}
