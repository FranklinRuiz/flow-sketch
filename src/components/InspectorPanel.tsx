import React, { useState, useEffect, useMemo, useId, useRef } from 'react'
import { useEditor } from '../context/EditorContext.tsx'
import { serializeSVG } from '../utils/svgUtils.ts'
import {
  findDashAnimation, dashCycleLength, hasLineAnimation, isStrokedOpenLine, readAnimOptions,
  DEFAULT_DASH_DUR, DEFAULT_ANIM_OPTIONS, type AnimOptions,
} from '../utils/arrowUtils.ts'
import AnimOptionsFields from './AnimOptionsFields.tsx'

// ─── AttrRow ─────────────────────────────────────────────────────────────────

interface AttrRowProps {
  readonly attrName:  string
  readonly attrValue: string
  readonly onSet:     (name: string, value: string) => void
  readonly onDelete:  (name: string) => void
}

function AttrRow({ attrName, attrValue, onSet, onDelete }: AttrRowProps): React.ReactElement {
  const [localValue, setLocalValue] = useState(attrValue)

  useEffect(() => { setLocalValue(attrValue) }, [attrValue])

  const commit = (): void => {
    if (localValue !== attrValue) onSet(attrName, localValue)
  }

  return (
    <tr>
      <td className="attr-name">{attrName}</td>
      <td>
        <input
          className="attr-value-input"
          value={localValue}
          aria-label={attrName}
          onChange={e => setLocalValue(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
      </td>
      <td>
        <button className="attr-del" title={`Eliminar atributo ${attrName}`} aria-label={`Eliminar atributo ${attrName}`} onClick={() => onDelete(attrName)}>
          ×
        </button>
      </td>
    </tr>
  )
}

// ─── AttributeTable ──────────────────────────────────────────────────────────

function AttributeTable({ node }: { readonly node: Element }): React.ReactElement {
  const { setAttrOnSelected, removeAttrFromSelected, addAttrToSelected } = useEditor()
  const [newName,  setNewName]  = useState('')
  const [newValue, setNewValue] = useState('')
  const nameId  = useId()
  const valueId = useId()

  // Los data-fs-* son marcas internas de la herramienta: editarlas a mano rompería la animación.
  const attrs = Array.from(node.attributes).filter(a => !a.name.startsWith('data-fs-'))

  const handleAdd = (): void => {
    const name = newName.trim()
    if (!name) return
    const ok = addAttrToSelected(name, newValue)
    if (ok) { setNewName(''); setNewValue('') }
  }

  return (
    <>
      <table className="attr-table">
        <tbody>
          {attrs.map(attr => (
            <AttrRow
              key={attr.name}
              attrName={attr.name}
              attrValue={attr.value}
              onSet={setAttrOnSelected}
              onDelete={removeAttrFromSelected}
            />
          ))}
        </tbody>
      </table>
      <div className="attr-add">
        <label htmlFor={nameId} className="sr-only">Nombre del atributo</label>
        <input
          id={nameId}
          className="attr-add-input attr-add-name"
          placeholder="atributo"
          value={newName}
          onChange={e => setNewName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleAdd() }}
        />
        <label htmlFor={valueId} className="sr-only">Valor del atributo</label>
        <input
          id={valueId}
          className="attr-add-input attr-add-value"
          placeholder="valor"
          value={newValue}
          onChange={e => setNewValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleAdd() }}
        />
        <button className="btn btn-small" onClick={handleAdd} aria-label="Agregar atributo">+</button>
      </div>
    </>
  )
}

// ─── RawXMLEditor ────────────────────────────────────────────────────────────

function RawXMLEditor({ node }: { readonly node: Element }): React.ReactElement {
  const { applyRawXML, treeVersion } = useEditor()
  const [rawText, setRawText] = useState(() => serializeSVG(node))
  const [error,   setError]   = useState('')

  useEffect(() => {
    setRawText(serializeSVG(node))
    setError('')
  }, [node, treeVersion])

  const handleApply = (): void => {
    const result = applyRawXML(rawText)
    setError(result.error ?? '')
  }

  return (
    <>
      <textarea
        className="raw-xml"
        spellCheck={false}
        value={rawText}
        aria-label="Código SVG del elemento"
        onChange={e => setRawText(e.target.value)}
      />
      <div className="raw-actions">
        <button className="btn btn-small" onClick={handleApply}>Aplicar código</button>
      </div>
      {error && <div className="raw-error" role="alert">{error}</div>}
    </>
  )
}

// ─── AnimationSection ────────────────────────────────────────────────────────

function AnimationSection({ node }: { readonly node: Element }): React.ReactElement | null {
  const { addDashAnimation, animateSelected, removeDashAnimation } = useEditor()
  const fromId = useId()
  const toId   = useId()
  const durId  = useId()

  const animatable = isStrokedOpenLine(node) || !!node.getAttribute('stroke-dasharray')
  const animated   = hasLineAnimation(node)
  const current    = readAnimOptions(node)
  const existing   = useMemo(() => findDashAnimation(node), [node])

  const [opts, setOpts] = useState<AnimOptions>(current ?? DEFAULT_ANIM_OPTIONS)

  const defaultTo = useMemo((): string => {
    const cycle = dashCycleLength(node.getAttribute('stroke-dasharray') ?? '')
    return cycle > 0 ? String(-cycle) : '-14'
  }, [node])

  const [from, setFrom] = useState('0')
  const [to,   setTo]   = useState(defaultTo)
  const [dur,  setDur]  = useState(DEFAULT_DASH_DUR)

  useEffect(() => {
    const manual = existing && !existing.hasAttribute('values')
    setFrom(manual ? existing.getAttribute('from') ?? '0' : '0')
    setTo(manual ? existing.getAttribute('to') ?? defaultTo : defaultTo)
    setDur(manual ? existing.getAttribute('dur') ?? DEFAULT_DASH_DUR : DEFAULT_DASH_DUR)
  }, [existing, defaultTo])

  if (!animatable && !animated) {
    return <p className="panel-note panel-note--flush">Este elemento no es una línea, así que no se puede animar.</p>
  }

  return (
    <div className="anim-section">
      <AnimOptionsFields value={opts} onChange={setOpts} />
      <button className="btn btn-primary btn-block" onClick={() => animateSelected(opts)}>
        {animated ? 'Aplicar cambios' : 'Animar'}
      </button>
      {animated && (
        <button className="btn btn-quiet-danger btn-block" onClick={removeDashAnimation}>Quitar animación</button>
      )}
      <details className="anim-advanced">
        <summary>Marcha con valores exactos</summary>
        <div className="anim-fields">
          <div>
            <label className="field-label" htmlFor={fromId}>Desde</label>
            <input id={fromId} className="attr-value-input" value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor={toId}>Hasta</label>
            <input id={toId} className="attr-value-input" value={to} onChange={e => setTo(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor={durId}>Duración</label>
            <input id={durId} className="attr-value-input" value={dur} onChange={e => setDur(e.target.value)} />
          </div>
        </div>
        <button className="btn btn-small" onClick={() => addDashAnimation(from, to, dur)}>Aplicar valores</button>
      </details>
    </div>
  )
}

// ─── Todas las flechas (sin selección) ───────────────────────────────────────

function AllArrowsPanel(): React.ReactElement {
  const { arrows, animateAllArrows, removeAllAnimations, currentRootRef, treeVersion } = useEditor()
  // Al abrir un dibujo ya animado, las opciones parten de cómo está animado.
  const [opts, setOpts] = useState<AnimOptions>(() => {
    const used = arrows.map(readAnimOptions).find(o => o !== null)
    return used ?? DEFAULT_ANIM_OPTIONS
  })

  const root = currentRootRef.current
  const anyAnimated = useMemo(
    () => !!root?.querySelector('animate[attributeName="stroke-dashoffset"], [data-fs-anim]'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [root, treeVersion],
  )
  const n = arrows.length

  return (
    <div className="inspector-body">
      <h2 className="inspector-title">Animar todas</h2>
      {n === 0 ? (
        <p className="panel-note panel-note--flush">
          Este dibujo no tiene flechas reconocibles. Haz clic en una línea del dibujo para animarla.
        </p>
      ) : (
        <>
          <AnimOptionsFields value={opts} onChange={setOpts} withSequence />
          <button className="btn btn-primary btn-block" onClick={() => animateAllArrows(opts)}>
            Animar {n} {n === 1 ? 'flecha' : 'flechas'}
          </button>
        </>
      )}
      {anyAnimated && (
        <button className="btn btn-ghost btn-block" onClick={removeAllAnimations}>Quitar animaciones</button>
      )}
      {n > 0 && (
        <p className="panel-note panel-note--flush panel-note--end">
          Para cambiar solo una, haz clic en ella en el dibujo o en la lista.
        </p>
      )}
    </div>
  )
}

// ─── InspectorPanel ──────────────────────────────────────────────────────────

const TAG_NAMES: Record<string, string> = {
  svg: 'Dibujo completo', g: 'Grupo', path: 'Trazo', line: 'Línea', polyline: 'Línea', rect: 'Rectángulo',
  circle: 'Círculo', ellipse: 'Elipse', polygon: 'Polígono', text: 'Texto', image: 'Imagen',
}

/** Número que cambia cuando se monta otro documento (abrir, pegar, deshacer). */
function useDocumentKey(root: Element | null): number {
  const last = useRef<{ root: Element | null; key: number }>({ root: null, key: 0 })
  if (last.current.root !== root) last.current = { root, key: last.current.key + 1 }
  return last.current.key
}

export default function InspectorPanel(): React.ReactElement {
  const {
    selectedNode, treeVersion, selectionVersion, arrows, clearSelection, deleteSelected, currentRootRef,
  } = useEditor()
  // Se recuerdan al cambiar de elemento: quien edita atributos suele revisar varios seguidos.
  const [showAttrs, setShowAttrs] = useState(false)
  const [showCode,  setShowCode]  = useState(false)
  const docKey = useDocumentKey(currentRootRef.current)

  if (!selectedNode) {
    return (
      <aside className="inspector-panel" aria-label="Animación">
        <AllArrowsPanel key={docKey} />
      </aside>
    )
  }

  const index = arrows.indexOf(selectedNode)
  const title = index >= 0 ? `Flecha ${index + 1}` : TAG_NAMES[selectedNode.tagName] ?? `<${selectedNode.tagName}>`

  return (
    <aside className="inspector-panel" aria-label="Elemento seleccionado">
      <div className="inspector-body">
        <div className="inspector-head">
          <h2 className="inspector-title">{title}</h2>
          {selectedNode !== currentRootRef.current && (
            <button className="btn btn-ghost btn-icon" onClick={deleteSelected} title="Eliminar elemento (Supr)" aria-label="Eliminar elemento">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2.5 4h9M5.5 4V2.5h3V4M3.7 4l.5 7.5h5.6l.5-7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          )}
          <button className="btn btn-ghost btn-icon" onClick={clearSelection} title="Quitar selección (Esc)" aria-label="Quitar selección">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        <AnimationSection key={`${selectionVersion}-${treeVersion}`} node={selectedNode} />

        <details className="fold" open={showAttrs} onToggle={e => setShowAttrs(e.currentTarget.open)}>
          <summary>Atributos</summary>
          <AttributeTable key={selectionVersion} node={selectedNode} />
        </details>
        <details className="fold" open={showCode} onToggle={e => setShowCode(e.currentTarget.open)}>
          <summary>Código SVG</summary>
          {showCode && <RawXMLEditor key={selectionVersion} node={selectedNode} />}
        </details>
      </div>
    </aside>
  )
}
