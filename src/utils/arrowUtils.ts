import { SVG_NS } from './svgUtils.ts'

// ─── Tipos y opciones ───────────────────────────────────────────────────────

/** marcha: guiones que avanzan · trazado: la línea se dibuja · punto: un círculo recorre la línea */
export type AnimStyle = 'march' | 'draw' | 'dot'
export type AnimSpeed = 'slow' | 'normal' | 'fast'

export interface AnimOptions {
  style:    AnimStyle
  speed:    AnimSpeed
  reverse:  boolean
  /** Solo trazado y punto: las flechas se animan una tras otra, de izquierda a derecha. */
  sequence: boolean
}

export const DEFAULT_ANIM_OPTIONS: AnimOptions = { style: 'march', speed: 'normal', reverse: false, sequence: false }

export const STYLE_LABELS: Record<AnimStyle, string> = { march: 'Marcha', draw: 'Trazado', dot: 'Punto viajero' }
export const SPEED_LABELS: Record<AnimSpeed, string> = { slow: 'Lenta', normal: 'Normal', fast: 'Rápida' }

// Segundos por ciclo de guiones (marcha) o por recorrido de una flecha (trazado / punto).
const MARCH_DUR: Record<AnimSpeed, number> = { slow: 1.2, normal: 0.6, fast: 0.3 }
const TRAVEL_DUR: Record<AnimSpeed, number> = { slow: 2.4, normal: 1.2, fast: 0.6 }

export const DEFAULT_DASH_DUR = `${MARCH_DUR.normal}s`

// ─── Marcas en el DOM ───────────────────────────────────────────────────────
// Todo lo que agrega la herramienta queda marcado, para poder quitarlo y dejar
// el SVG exactamente como estaba.

const DASH_ATTR = 'stroke-dashoffset'
/** En cada <animate>, <animateMotion> o <circle> generado. */
const GENERATED = 'data-fs-anim'
/** Guarda el stroke-dasharray original ('' si no tenía) cuando la herramienta lo cambia. */
const ORIG_DASH = 'data-fs-orig-dash'
/** Guarda el `d` original cuando el trazado une los tramos de una flecha con codos. */
const ORIG_D = 'data-fs-orig-d'
/** Opciones con las que se animó el elemento (JSON), para mostrarlas en el inspector. */
const OPTS_ATTR = 'data-fs-opts'

// ─── Utilidades ─────────────────────────────────────────────────────────────

/** Largo de un ciclo del patrón de guiones: el desplazamiento que hace que el bucle sea continuo. */
export function dashCycleLength(dasharray: string): number {
  const parts = dasharray.trim().split(/[\s,]+/).map(Number).filter(n => Number.isFinite(n) && n > 0)
  const sum = parts.reduce((a, b) => a + b, 0)
  // Con cantidad impar de valores el navegador repite la lista para completar el patrón.
  return parts.length % 2 === 1 ? sum * 2 : sum
}

const PAINT_DEFAULTS: Record<string, string> = { stroke: 'none', fill: 'black', 'stroke-width': '1' }

/**
 * Valor efectivo de una propiedad de presentación SVG (stroke, fill…), que se
 * hereda. Se resuelve primero con el estilo en línea y el atributo de cada
 * ancestro (así define los colores Excalidraw), y solo si no aparece se usa
 * getComputedStyle, que cubre colores puestos por hojas de estilo. No se usa
 * getComputedStyle primero porque jsdom (las pruebas) ignora los atributos de
 * presentación y devuelve el valor inicial de CSS.
 */
function paintProp(el: Element, prop: string): string {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const v = (n as SVGElement).style?.getPropertyValue(prop) || n.getAttribute(prop)
    if (v) return v.trim()
  }
  const computed = getComputedStyle(el).getPropertyValue(prop).trim()
  return computed || (PAINT_DEFAULTS[prop] ?? '')
}

function strokeWidthOf(el: Element): number {
  const sw = Number.parseFloat(paintProp(el, 'stroke-width'))
  return Number.isFinite(sw) && sw > 0 ? sw : 2
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

function svgEl(doc: Document, tag: string, attrs: Record<string, string>): Element {
  const el = doc.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}

// ─── Detección de líneas y flechas ──────────────────────────────────────────

const LINE_TAGS = new Set(['path', 'line', 'polyline'])
const NON_RENDERED = 'defs, marker, mask, clipPath, symbol, pattern'
const NO_PAINT = new Set(['none', 'transparent', 'rgba(0, 0, 0, 0)'])

/** Línea con trazo visible y sin relleno: lo que se puede animar. */
export function isStrokedOpenLine(el: Element): boolean {
  if (!LINE_TAGS.has(el.tagName) || el.closest(NON_RENDERED) || el.hasAttribute(GENERATED)) return false
  if (NO_PAINT.has(paintProp(el, 'stroke')) || Number.parseFloat(paintProp(el, 'stroke-width')) === 0) return false
  return el.tagName !== 'path' || paintProp(el, 'fill') === 'none'
}

/**
 * Excalidraw exporta cada flecha/línea como
 *   <g stroke-linecap="round"><g transform><path trazo/></g><g transform><path punta/></g>…</g>
 * El primer <g> hijo es el trazo; los siguientes son las puntas. Los
 * rectángulos, elipses y rombos tienen los <path> directamente dentro del
 * <g>, así que no entran en este patrón.
 * Se exige al menos una punta: las líneas sin punta (un solo <g> hijo) suelen
 * ser trazos decorativos de íconos, no conectores del diagrama.
 */
function excalidrawShaft(g: Element): Element | null {
  if (g.getAttribute('stroke-linecap') !== 'round') return null
  const kids = Array.from(g.children)
  if (kids.length < 2) return null
  // Los puntos viajeros generados viven junto al trazo: no cuentan para el patrón.
  const allPathGroups = kids.every(k =>
    k.tagName === 'g' && k.children.length > 0
    && Array.from(k.children).every(c => c.tagName === 'path' || c.hasAttribute(GENERATED)))
  if (!allPathGroups) return null
  return Array.from(kids[0].children).find(isStrokedOpenLine) ?? null
}

/** SVG genérico: líneas con marker-start / marker-end (la punta la pone el marker). */
function hasMarker(el: Element): boolean {
  const cs = getComputedStyle(el)
  const set = (v: string): boolean => !!v && v !== 'none'
  return set(cs.markerEnd) || set(cs.markerStart)
    || el.hasAttribute('marker-end') || el.hasAttribute('marker-start')
}

/** Devuelve los trazos de flecha (sin las puntas), en orden de documento. El SVG debe estar montado. */
export function findArrowShafts(root: Element): Element[] {
  const shafts = new Set<Element>()
  for (const g of Array.from(root.querySelectorAll('g'))) {
    const shaft = excalidrawShaft(g)
    if (shaft) shafts.add(shaft)
  }
  for (const el of Array.from(root.querySelectorAll('path, line, polyline'))) {
    if (isStrokedOpenLine(el) && hasMarker(el)) shafts.add(el)
  }
  return Array.from(shafts).sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
}

/**
 * La flecha a la que pertenece un elemento (su punta, su trazo o el punto que la
 * recorre), o null si no es parte de una. Así un clic en la punta elige la flecha.
 */
export function arrowShaftOf(el: Element): Element | null {
  let node: Element | null = el
  while (node?.tagName === 'circle' && node.hasAttribute(GENERATED)) node = node.previousElementSibling
  if (!node) return null
  for (let g = node.closest('g'); g; g = g.parentElement?.closest('g') ?? null) {
    const shaft = excalidrawShaft(g)
    if (shaft) return shaft
  }
  return isStrokedOpenLine(node) && hasMarker(node) ? node : null
}

// ─── Geometría ──────────────────────────────────────────────────────────────

type Geometry = SVGGeometryElement & { getTotalLength?: () => number }

function totalLength(el: Element): number {
  const fn = (el as Geometry).getTotalLength
  if (typeof fn !== 'function') return 0
  try { return fn.call(el) } catch { return 0 }
}

/** Punto de inicio en coordenadas de pantalla (para ordenar), o null si no se puede medir. */
function startPoint(el: Element): { x: number; y: number } | null {
  const g = el as Geometry
  if (typeof g.getPointAtLength !== 'function' || typeof g.getScreenCTM !== 'function') return null
  try {
    const p = g.getPointAtLength(0)
    const m = g.getScreenCTM()
    if (!m) return null
    return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f }
  } catch { return null }
}

/** Ordena las flechas por su punto de inicio: de izquierda a derecha y, en la misma columna, de arriba abajo. */
function orderLeftToRight(els: Element[]): Element[] {
  const pts = new Map(els.map((el, i) => [el, startPoint(el) ?? { x: i, y: 0 }]))
  const COLUMN = 12
  return [...els].sort((a, b) => {
    const pa = pts.get(a)!, pb = pts.get(b)!
    return Math.abs(pa.x - pb.x) > COLUMN ? pa.x - pb.x : pa.y - pb.y
  })
}

/** Separación máxima entre el fin de un tramo y el inicio del siguiente (Excalidraw los desvía un poco). */
const JOIN_TOLERANCE = 5

/**
 * Une los subtrazos de un path en un solo recorrido. Excalidraw parte las
 * flechas con codos en un subtrazo por tramo y a menudo dibuja cada uno dos
 * veces: se encadenan los que siguen donde terminó el anterior y se omiten los
 * repetidos. `joined` indica si hubo tramos que unir.
 */
export function chainSubpaths(d: string): { d: string; joined: boolean } {
  const subs = d.trim().split(/(?=[Mm])/).map(t => t.trim()).filter(Boolean)
  // Con comandos relativos o H, V y Z el punto final no son los dos últimos números.
  if (subs.length < 2 || /[a-zHVZ]/.test(d.replace(/e[-+]?\d/gi, ''))) return { d: subs[0] ?? d, joined: false }

  const ends = (t: string): { x0: number; y0: number; x1: number; y1: number } => {
    const n = (t.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? []).map(Number)
    return { x0: n[0], y0: n[1], x1: n[n.length - 2], y1: n[n.length - 1] }
  }
  let out  = subs[0]
  let last = ends(subs[0])
  let joined = false
  for (const sub of subs.slice(1)) {
    const cur = ends(sub)
    const gap     = Math.hypot(cur.x0 - last.x1, cur.y0 - last.y1)
    const toStart = Math.hypot(cur.x0 - last.x0, cur.y0 - last.y0)
    if (gap > JOIN_TOLERANCE || gap >= toStart) continue
    // El inicio del tramo pasa a ser una línea hasta él: nula si coinciden, mínima si no.
    out += ` L${sub.slice(1).trim()}`
    last = cur
    joined = true
  }
  return { d: out, joined }
}

/** Recorrido completo de la línea, de inicio a fin, como datos de path. */
export function motionPathData(el: Element): string | null {
  if (el.tagName === 'line') {
    const a = (n: string): string => el.getAttribute(n) ?? '0'
    return `M${a('x1')} ${a('y1')} L${a('x2')} ${a('y2')}`
  }
  if (el.tagName === 'polyline') {
    const pts = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/)
    if (pts.length < 4) return null
    const pairs: string[] = []
    for (let i = 0; i + 1 < pts.length; i += 2) pairs.push(`${pts[i]} ${pts[i + 1]}`)
    return `M${pairs.join(' L')}`
  }
  const d = el.getAttribute('d')?.trim()
  return d ? chainSubpaths(d).d : null
}

// ─── Aplicar y quitar animaciones ───────────────────────────────────────────

function rememberDash(el: Element): void {
  if (!el.hasAttribute(ORIG_DASH)) el.setAttribute(ORIG_DASH, el.getAttribute('stroke-dasharray') ?? '')
}

function generatedDots(el: Element): Element[] {
  const dots: Element[] = []
  for (let n = el.nextElementSibling; n && n.tagName === 'circle' && n.hasAttribute(GENERATED); n = n.nextElementSibling) {
    dots.push(n)
  }
  return dots
}

export function findDashAnimation(node: Element): Element | null {
  return Array.from(node.children).find(
    ch => ch.tagName === 'animate' && ch.getAttribute('attributeName') === DASH_ATTR,
  ) ?? null
}

/** ¿Tiene alguna animación (propia del archivo o generada) que el inspector deba mostrar? */
export function hasLineAnimation(el: Element): boolean {
  return !!findDashAnimation(el) || generatedDots(el).length > 0
}

/** Opciones con las que se animó el elemento, si lo animó esta herramienta. */
export function readAnimOptions(el: Element): AnimOptions | null {
  const raw = el.getAttribute(OPTS_ATTR)
  if (!raw) return null
  try { return { ...DEFAULT_ANIM_OPTIONS, ...JSON.parse(raw) as Partial<AnimOptions> } } catch { return null }
}

/** Quita toda animación de la línea y le devuelve su punteado original. */
export function clearLineAnimation(el: Element): boolean {
  let removed = false
  Array.from(el.children).forEach(ch => {
    if (ch.hasAttribute(GENERATED) || (ch.tagName === 'animate' && ch.getAttribute('attributeName') === DASH_ATTR)) {
      ch.remove()
      removed = true
    }
  })
  generatedDots(el).forEach(d => { d.remove(); removed = true })
  if (el.hasAttribute(ORIG_DASH)) {
    const orig = el.getAttribute(ORIG_DASH) ?? ''
    if (orig) el.setAttribute('stroke-dasharray', orig)
    else el.removeAttribute('stroke-dasharray')
    el.removeAttribute(ORIG_DASH)
  }
  if (el.hasAttribute(ORIG_D)) {
    el.setAttribute('d', el.getAttribute(ORIG_D) ?? '')
    el.removeAttribute(ORIG_D)
  }
  el.removeAttribute(OPTS_ATTR)
  return removed
}

/** Animación de marcha con valores exactos (modo avanzado del inspector). */
export function setDashAnimation(node: Element, from: string, to: string, dur: string): void {
  findDashAnimation(node)?.remove()
  if (!node.getAttribute('stroke-dasharray')) {
    rememberDash(node)
    const sw = strokeWidthOf(node)
    node.setAttribute('stroke-dasharray', `${round(sw * 4)} ${round(sw * 3)}`)
  }
  node.appendChild(svgEl(node.ownerDocument, 'animate', {
    [GENERATED]: '', attributeName: DASH_ATTR, from, to, dur, repeatCount: 'indefinite',
  }))
}

interface Slot { index: number; count: number }

/**
 * Anima una línea con las opciones dadas. Con `slot` (secuencia) todas las
 * flechas comparten un ciclo de (count + 1) × duración y cada una se anima solo
 * en su tramo: así el conjunto se repite sincronizado. El tramo extra del final
 * deja ver el diagrama completo antes de volver a empezar.
 * Devuelve false si la línea no se puede medir (trazado y punto lo necesitan).
 */
export function animateLine(el: Element, opts: AnimOptions, slot?: Slot): boolean {
  clearLineAnimation(el)
  const doc = el.ownerDocument
  const useSlot = slot && opts.style !== 'march' && opts.sequence && slot.count > 1 ? slot : undefined

  if (opts.style === 'march') {
    rememberDash(el)
    let dasharray = el.getAttribute('stroke-dasharray') ?? ''
    if (dashCycleLength(dasharray) <= 0) {
      const sw = strokeWidthOf(el)
      dasharray = `${round(sw * 4)} ${round(sw * 3)}`
      el.setAttribute('stroke-dasharray', dasharray)
    }
    const cycle = round(dashCycleLength(dasharray))
    el.appendChild(svgEl(doc, 'animate', {
      [GENERATED]: '', attributeName: DASH_ATTR,
      from: '0', to: String(opts.reverse ? cycle : -cycle),
      dur: `${MARCH_DUR[opts.speed]}s`, repeatCount: 'indefinite',
    }))
    el.setAttribute(OPTS_ATTR, JSON.stringify(opts))
    return true
  }

  const travel = TRAVEL_DUR[opts.speed]
  // Tramos del ciclo: [0, s) espera · [s, e) anima · [e, 1] queda quieta.
  const timing = useSlot
    ? {
        dur: travel * (useSlot.count + 1),
        s: useSlot.index / (useSlot.count + 1),
        e: (useSlot.index + 1) / (useSlot.count + 1),
      }
    : { dur: travel / 0.75, s: 0, e: 0.75 }
  const keyTimes = `0;${round4(timing.s)};${round4(timing.e)};1`
  const dur = `${round(timing.dur)}s`

  if (opts.style === 'draw') {
    // El patrón de guiones empieza de nuevo en cada subtrazo: sin unirlos, los
    // tramos de una flecha con codos se dibujarían todos a la vez.
    const d = el.getAttribute('d')
    const chain = el.tagName === 'path' && d ? chainSubpaths(d) : null
    if (d && chain?.joined) {
      el.setAttribute(ORIG_D, d)
      el.setAttribute('d', chain.d)
    }
    const length = totalLength(el)
    if (length <= 0) { clearLineAnimation(el); return false }
    const L = round(length)
    const hidden = opts.reverse ? -L : L
    rememberDash(el)
    el.setAttribute('stroke-dasharray', `${L} ${L}`)
    el.appendChild(svgEl(doc, 'animate', {
      [GENERATED]: '', attributeName: DASH_ATTR,
      values: `${hidden};${hidden};0;0`, keyTimes, dur, repeatCount: 'indefinite',
    }))
    el.setAttribute(OPTS_ATTR, JSON.stringify(opts))
    return true
  }

  // Punto viajero: un círculo hermano de la línea (comparte su transform).
  const path = motionPathData(el)
  if (!path) return false
  const sw = strokeWidthOf(el)
  const stroke = paintProp(el, 'stroke')
  const dot = svgEl(doc, 'circle', {
    [GENERATED]: '', r: String(round(Math.max(2.5, sw * 2))), cx: '0', cy: '0',
    fill: NO_PAINT.has(stroke) ? '#1e1e1e' : stroke,
  })
  const [k0, k1] = opts.reverse ? ['1', '0'] : ['0', '1']
  dot.appendChild(svgEl(doc, 'animateMotion', {
    [GENERATED]: '', path, keyPoints: `${k0};${k0};${k1};${k1}`, keyTimes,
    calcMode: 'linear', dur, repeatCount: 'indefinite',
  }))
  // Visible solo mientras recorre su tramo.
  dot.appendChild(svgEl(doc, 'animate', {
    [GENERATED]: '', attributeName: 'opacity', values: useSlot ? '0;1;0;0' : '1;1;0;0',
    keyTimes, calcMode: 'discrete', dur, repeatCount: 'indefinite',
  }))
  el.after(dot)
  el.setAttribute(OPTS_ATTR, JSON.stringify(opts))
  return true
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** Anima todas las flechas detectadas. Devuelve cuántas se animaron. */
export function animateAllArrows(root: Element, opts: AnimOptions = DEFAULT_ANIM_OPTIONS): number {
  const shafts = opts.sequence ? orderLeftToRight(findArrowShafts(root)) : findArrowShafts(root)
  let count = 0
  shafts.forEach((shaft, index) => {
    if (animateLine(shaft, opts, { index, count: shafts.length })) count++
  })
  return count
}

/** Quita todas las animaciones de líneas del dibujo. Devuelve cuántas líneas cambiaron. */
export function removeAllDashAnimations(root: Element): number {
  const targets = new Set<Element>()
  root.querySelectorAll(`[${ORIG_DASH}], [${OPTS_ATTR}]`).forEach(el => targets.add(el))
  root.querySelectorAll('animate').forEach(a => {
    if (a.getAttribute('attributeName') === DASH_ATTR && a.parentElement) targets.add(a.parentElement)
  })
  root.querySelectorAll(`circle[${GENERATED}]`).forEach(dot => {
    if (dot.previousElementSibling) targets.add(dot.previousElementSibling)
  })
  let count = 0
  targets.forEach(t => { if (clearLineAnimation(t)) count++ })
  // Por si quedó algún generado suelto (p. ej. tras editar el XML a mano).
  root.querySelectorAll(`[${GENERATED}]`).forEach(el => el.remove())
  return count
}
