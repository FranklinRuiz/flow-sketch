export const SVG_NS = 'http://www.w3.org/2000/svg'

export const DEFAULT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">
  <defs>
    <marker id="arrowhead" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L9,3 z" fill="#e3ab49"></path>
    </marker>
  </defs>
  <rect x="20" y="70" width="110" height="60" rx="8" fill="#1e1d29" stroke="#5cb8a4" stroke-width="2"></rect>
  <text x="75" y="105" fill="#1a1a1a" font-family="monospace" font-size="14" text-anchor="middle" fill-opacity="0">Origen</text>
  <text x="75" y="105" fill="#e8e7f1" font-family="monospace" font-size="14" text-anchor="middle">Origen</text>
  <rect x="270" y="70" width="110" height="60" rx="8" fill="#1e1d29" stroke="#5cb8a4" stroke-width="2"></rect>
  <text x="325" y="105" fill="#e8e7f1" font-family="monospace" font-size="14" text-anchor="middle">Destino</text>
  <path id="demoArrow" d="M130 100 L265 100" stroke="#e3ab49" stroke-width="2.5" fill="none" stroke-dasharray="6 6" marker-end="url(#arrowhead)"></path>
</svg>`

export type ParseResult =
  | { ok: true;  root: Element }
  | { ok: false; error: string }

export interface NaturalSize {
  w: number
  h: number
}

export function parseSVGString(text: string): ParseResult {
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  } catch {
    return { ok: false, error: 'No se pudo interpretar el archivo como XML.' }
  }
  if (doc.querySelector('parsererror')) {
    return { ok: false, error: 'El archivo no es un SVG/XML válido.' }
  }
  const root = doc.documentElement
  if (root?.nodeName.toLowerCase() !== 'svg') {
    return { ok: false, error: 'El archivo no tiene un elemento <svg> raíz.' }
  }
  sanitizeSVG(root)
  return { ok: true, root }
}

// ─── Limpieza de contenido activo ───────────────────────────────────────────
// El SVG importado se inserta en la página (que está publicada), así que se le
// quita todo lo que pueda ejecutar código. Un diagrama no lo necesita.

const ACTIVE_TAGS = 'script, iframe, object, embed, foreignObject'
const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'action', 'formaction'])

/** Quita scripts, manejadores on*, URLs javascript: y contenido HTML embebido. Devuelve cuántas cosas quitó. */
export function sanitizeSVG(root: Element): number {
  let removed = 0
  root.querySelectorAll(ACTIVE_TAGS).forEach(el => { el.remove(); removed++ })
  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value.replace(/[\s\u0000-\u001f]/g, '').toLowerCase()
      const dangerousUrl = URL_ATTRS.has(name) && (value.startsWith('javascript:') || value.startsWith('data:text/html'))
      if (name.startsWith('on') || dangerousUrl) {
        el.removeAttribute(attr.name)
        removed++
      }
    }
  }
  return removed
}

export function serializeSVG(node: Node): string {
  return new XMLSerializer().serializeToString(node)
}

export function naturalSize(svg: Element): NaturalSize {
  const vb = svg.getAttribute('viewBox')
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return { w: parts[2], h: parts[3] }
    }
  }
  const w = Number.parseFloat(svg.getAttribute('width') ?? '300') || 300
  const h = Number.parseFloat(svg.getAttribute('height') ?? '150') || 150
  return { w, h }
}

const PICK_RADII = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18]

// Tolerancias (px de pantalla) para las líneas. Con zoom bajo una línea fina
// mide menos de 1 px y el muestreo por píxeles la puede saltar, así que las
// líneas se miden por geometría: ¿cae el clic dentro del trazo ensanchado?
const LINE_TOLERANCES = [2, 4, 6, 10]
const LINE_TAGS = 'path, line, polyline'

type StrokeHit = SVGGeometryElement & { isPointInStroke?: (p: DOMPointInit) => boolean }

let probeSvg: SVGSVGElement | null = null

/** SVG oculto donde se prueban copias de las líneas, para no tocar el documento del usuario. */
function getProbeSvg(): SVGSVGElement {
  if (!probeSvg || !probeSvg.isConnected) {
    probeSvg = document.createElementNS(SVG_NS, 'svg')
    probeSvg.setAttribute('aria-hidden', 'true')
    probeSvg.setAttribute('style', 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none')
    document.body.appendChild(probeSvg)
  }
  return probeSvg
}

/** Distancia (en px de pantalla, según las tolerancias) del clic a la línea, o null si está lejos. */
function lineDistance(el: Element, x: number, y: number): number | null {
  const g = el as StrokeHit
  if (typeof g.isPointInStroke !== 'function' || typeof g.getScreenCTM !== 'function') return null
  const m = g.getScreenCTM()
  if (!m) return null
  const scale = Math.hypot(m.a, m.b) || 1
  const p = new DOMPoint(x, y).matrixTransform(m.inverse())

  // Copia sin hijos, sin guiones (un clic en el hueco de una línea punteada
  // también cuenta) y con el trazo ensanchado a la tolerancia.
  const probe = el.cloneNode(false) as StrokeHit
  probe.removeAttribute('transform')
  probe.setAttribute('style', 'stroke:#000;stroke-dasharray:none;fill:none')
  const svg = getProbeSvg()
  svg.appendChild(probe)
  try {
    for (const tol of LINE_TOLERANCES) {
      probe.style.strokeWidth = `${(2 * tol) / scale}px`
      if (probe.isPointInStroke!(p)) return tol
    }
    return null
  } finally {
    probe.remove()
  }
}

/** Líneas con trazo visible cuyo recuadro (agrandado por la tolerancia máxima) contiene el clic. */
function nearbyLines(container: Element, x: number, y: number): Element[] {
  const pad = LINE_TOLERANCES[LINE_TOLERANCES.length - 1]
  return Array.from(container.querySelectorAll(LINE_TAGS)).filter(el => {
    if (el.closest('defs, marker, mask, clipPath, symbol, pattern')) return false
    const r = el.getBoundingClientRect()
    if (x < r.left - pad || x > r.right + pad || y < r.top - pad || y > r.bottom + pad) return false
    const cs = getComputedStyle(el)
    return cs.stroke !== 'none' && cs.visibility !== 'hidden'
  })
}

// Un elemento que cubre casi todo el dibujo (el fondo que exporta Excalidraw)
// solo se elige si no hay nada más cerca del clic.
const BACKGROUND_COVERAGE = 0.9

/**
 * Elige el elemento que el usuario quiso clicar: el más cercano al punto
 * (a igual distancia, el más pequeño), ignorando el fondo si hay otra cosa.
 */
export function pickElementNear(x: number, y: number, container: Element): Element | null {
  const distance = new Map<Element, number>()

  const check = (px: number, py: number, r: number): void => {
    const el = document.elementFromPoint(px, py)
    if (el && el !== container && container.contains(el) && !distance.has(el)) distance.set(el, r)
  }

  check(x, y, 0)
  for (const r of PICK_RADII) {
    const pts: [number, number][] = [
      [x - r, y], [x + r, y], [x, y - r], [x, y + r],
      [x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r],
    ]
    for (const [px, py] of pts) check(px, py, r)
  }

  for (const line of nearbyLines(container, x, y)) {
    const d = lineDistance(line, x, y)
    if (d !== null && d < (distance.get(line) ?? Infinity)) distance.set(line, d)
  }

  if (distance.size === 0) return null

  const area = (el: Element): number => {
    const r = el.getBoundingClientRect()
    return Math.max(r.width * r.height, 1)
  }
  const drawing = container.querySelector('svg')
  const drawingArea = drawing ? area(drawing) : Infinity
  const isBackground = (el: Element): boolean => el !== drawing && area(el) >= drawingArea * BACKGROUND_COVERAGE

  const all = Array.from(distance.keys())
  const foreground = all.filter(el => !isBackground(el))
  const candidates = foreground.length > 0 ? foreground : all

  candidates.sort((a, b) => distance.get(a)! - distance.get(b)! || area(a) - area(b))
  return candidates[0]
}
