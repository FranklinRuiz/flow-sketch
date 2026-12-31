import React, { useState, useCallback, useEffect, useRef } from 'react'
import { useEditor } from '../context/EditorContext.tsx'
import { hasLineAnimation, readAnimOptions, STYLE_LABELS } from '../utils/arrowUtils.ts'

interface TreeNodeProps {
  readonly node:         Element
  readonly depth:        number
  readonly selectedNode: Element | null
  readonly onSelect:     (node: Element) => void
  readonly collapsed:    Set<Element>
  readonly onToggle:     (node: Element) => void
}

function TreeNode({ node, depth, selectedNode, onSelect, collapsed, onToggle }: TreeNodeProps): React.ReactElement {
  const elementChildren = Array.from(node.children)
  const hasChildren = elementChildren.length > 0
  const isSelected  = node === selectedNode
  const isCollapsed = collapsed.has(node)

  const tagName = node.tagName
  const id      = node.getAttribute('id')
  const cls     = node.getAttribute('class')

  return (
    <>
      <div
        className={`tree-row${isSelected ? ' active' : ''}`}
        style={{ paddingLeft: (depth * 14 + 8) + 'px' }}
      >
        {hasChildren ? (
          <button
            type="button"
            className="tree-toggle"
            aria-label={isCollapsed ? `Desplegar ${tagName}` : `Plegar ${tagName}`}
            aria-expanded={!isCollapsed}
            onClick={e => { e.stopPropagation(); onToggle(node) }}
          >
            {isCollapsed ? '▸' : '▾'}
          </button>
        ) : (
          <span className="tree-toggle" aria-hidden="true" />
        )}
        <button
          type="button"
          className="tree-label"
          onClick={() => onSelect(node)}
        >
          <span className="tag-name">{tagName}</span>
          {id  && <span className="tag-id">#{id}</span>}
          {cls && <span className="tag-class">.{cls.trim().split(/\s+/).join('.')}</span>}
        </button>
      </div>

      {hasChildren && !isCollapsed && (
        <div>
          {elementChildren.map((child, i) => (
            <TreeNode
              key={`${child.tagName}-${i}`}
              node={child}
              depth={depth + 1}
              selectedNode={selectedNode}
              onSelect={onSelect}
              collapsed={collapsed}
              onToggle={onToggle}
            />
          ))}
        </div>
      )}
    </>
  )
}

/** Las flechas del dibujo: pasar el cursor las resalta, un clic las selecciona. */
function ArrowList(): React.ReactElement {
  const { arrows, selectedNode, selectNode, updateHighlight, resetHighlight } = useEditor()
  const activeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest' }) }, [selectedNode])

  if (arrows.length === 0) {
    return (
      <p className="panel-note">
        No hay flechas en este dibujo. Se reconocen las flechas con punta de Excalidraw. Para animar otra
        línea, haz clic en ella.
      </p>
    )
  }

  return (
    <ul className="arrow-list">
      {arrows.map((arrow, i) => {
        const active = arrow === selectedNode
        const opts = readAnimOptions(arrow)
        const status = !hasLineAnimation(arrow) ? 'Sin animar' : opts ? STYLE_LABELS[opts.style] : 'Animada'
        return (
          <li key={i}>
            <button
              type="button"
              ref={active ? activeRef : undefined}
              className={`arrow-item ${active ? 'arrow-item--on' : ''}`}
              aria-pressed={active}
              onClick={() => selectNode(arrow)}
              onMouseEnter={() => updateHighlight(arrow)}
              onMouseLeave={resetHighlight}
              onFocus={() => updateHighlight(arrow)}
              onBlur={resetHighlight}
            >
              <span>Flecha {i + 1}</span>
              <span className="arrow-status">{status}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

type Tab = 'arrows' | 'layers'

export default function TreePanel(): React.ReactElement {
  const { currentRootRef, selectedNode, selectNode, treeVersion, arrows } = useEditor()
  const [tab, setTab] = useState<Tab>('arrows')
  const [collapsed, setCollapsed] = useState<Set<Element>>(new Set())

  const handleToggle = useCallback((node: Element): void => {
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(node)) next.delete(node)
      else next.add(node)
      return next
    })
  }, [])

  const root = currentRootRef.current

  return (
    <aside className="tree-panel" aria-label="Contenido del dibujo">
      <div className="panel-header">
        <div className="seg" role="group" aria-label="Qué mostrar">
          <button type="button" className={`seg-item ${tab === 'arrows' ? 'seg-item--on' : ''}`}
            aria-pressed={tab === 'arrows'} onClick={() => setTab('arrows')}>
            Flechas{arrows.length > 0 && ` (${arrows.length})`}
          </button>
          <button type="button" className={`seg-item ${tab === 'layers' ? 'seg-item--on' : ''}`}
            aria-pressed={tab === 'layers'} onClick={() => setTab('layers')}>
            Capas
          </button>
        </div>
      </div>
      {tab === 'arrows' ? (
        <div className="list-scroll"><ArrowList /></div>
      ) : (
        <div className="tree">
          {root && (
            <TreeNode
              key={treeVersion}
              node={root}
              depth={0}
              selectedNode={selectedNode}
              onSelect={selectNode}
              collapsed={collapsed}
              onToggle={handleToggle}
            />
          )}
        </div>
      )}
    </aside>
  )
}
