import { describe, it, expect, afterEach } from 'vitest'
import excalidrawSample from './__fixtures__/excalidraw-arquitectura.svg?raw'
import {
  findArrowShafts,
  animateAllArrows,
  removeAllDashAnimations,
  setDashAnimation,
  clearLineAnimation,
  findDashAnimation,
  dashCycleLength,
} from './arrowUtils.ts'

// ─── Helpers ────────────────────────────────────────────────────────────────

const SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300">'

/** Monta el SVG en el documento, como hace el editor (la detección lo necesita). */
function mount(svg: string): Element {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = document.importNode(doc.documentElement, true)
  document.body.appendChild(root)
  return root
}

/** Flecha tal como la exporta Excalidraw: trazo + una o más puntas, cada uno en su <g>. */
function excalidrawArrow(id: string, extraShaftAttrs = '', heads = 2): string {
  const head = `<g transform="translate(0 0)"><path d="M90 -5 L100 0" stroke="#1e1e1e" stroke-width="2" fill="none"/></g>`
  return `<g stroke-linecap="round">`
    + `<g transform="translate(0 0)"><path id="${id}" d="M0 0 C30 0 60 0 100 0" stroke="#1e1e1e" stroke-width="2" fill="none" ${extraShaftAttrs}/></g>`
    + head.repeat(heads)
    + `</g><mask></mask>`
}

/** Rectángulo tal como lo exporta Excalidraw: los <path> van directo dentro del <g>. */
const EXCALIDRAW_RECT = `<g stroke-linecap="round" transform="translate(10 10)">`
  + `<path d="M0 0 L100 0 L100 50 L0 50" stroke="none" stroke-width="0" fill="#a5d8ff"/>`
  + `<path id="rect-stroke" d="M0 0 C50 0 100 0 100 0 M100 0 C100 50 100 50 100 50" stroke="#1e1e1e" stroke-width="2" fill="none"/>`
  + `</g>`

const ids = (els: Element[]): string[] => els.map(e => e.id).sort()

afterEach(() => { document.body.innerHTML = '' })

// ─── dashCycleLength ────────────────────────────────────────────────────────

describe('dashCycleLength', () => {
  it('suma los valores de un patrón par', () => {
    expect(dashCycleLength('8 6')).toBe(14)
    expect(dashCycleLength('8,9')).toBe(17)
  })

  it('duplica un patrón impar, porque el navegador lo repite para completarlo', () => {
    expect(dashCycleLength('5')).toBe(10)
    expect(dashCycleLength('4 2 1')).toBe(14)
  })

  it('devuelve 0 sin patrón válido', () => {
    expect(dashCycleLength('')).toBe(0)
    expect(dashCycleLength('none')).toBe(0)
  })
})

// ─── findArrowShafts ────────────────────────────────────────────────────────

describe('findArrowShafts', () => {
  it('detecta el trazo de una flecha de Excalidraw y no sus puntas', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a1')}</svg>`)
    expect(ids(findArrowShafts(root))).toEqual(['a1'])
  })

  it('ignora las líneas sin punta (trazos decorativos de íconos)', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('linea', '', 0)}</svg>`)
    expect(findArrowShafts(root)).toHaveLength(0)
  })

  it('ignora rectángulos, también dentro de un marco con clip-path', () => {
    const root = mount(`${SVG_OPEN}${EXCALIDRAW_RECT}<g clip-path="url(#f)">${EXCALIDRAW_RECT}</g></svg>`)
    expect(findArrowShafts(root)).toHaveLength(0)
  })

  it('ignora trazos transparentes', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('invisible').replace('stroke="#1e1e1e" stroke-width="2" fill="none" ', 'stroke="transparent" stroke-width="2" fill="none" ')}</svg>`)
    expect(findArrowShafts(root)).toHaveLength(0)
  })

  it('detecta líneas genéricas con marker y no los paths dentro de <marker>', () => {
    const root = mount(`${SVG_OPEN}
      <defs><marker id="m"><path d="M0,0 L0,6 L9,3" stroke="#000" fill="none"/></marker></defs>
      <line id="con-marker" x1="0" y1="0" x2="100" y2="0" stroke="#000" marker-end="url(#m)"/>
      <path id="sin-marker" d="M0 50 L100 50" stroke="#000" fill="none"/>
    </svg>`)
    expect(ids(findArrowShafts(root))).toEqual(['con-marker'])
  })

  it('en el diagrama real de Excalidraw encuentra las 24 flechas y ninguna línea de ícono', () => {
    const root = mount(excalidrawSample)
    const shafts = findArrowShafts(root)
    expect(shafts).toHaveLength(24)
    // Cada trazo es el primer <g> de un grupo que tiene además al menos una punta.
    for (const s of shafts) {
      const arrowGroup = s.parentElement!.parentElement!
      expect(arrowGroup.firstElementChild).toBe(s.parentElement)
      expect(arrowGroup.children.length).toBeGreaterThanOrEqual(2)
    }
  })
})

// ─── Animación individual ───────────────────────────────────────────────────

describe('setDashAnimation / clearLineAnimation', () => {
  it('agrega un <animate> de stroke-dashoffset infinito', () => {
    const root = mount(`${SVG_OPEN}<path id="p" d="M0 0 L10 0" stroke-dasharray="4 2"/></svg>`)
    const p = root.querySelector('#p')!
    setDashAnimation(p, '0', '-6', '1s')
    const anim = findDashAnimation(p)!
    expect(anim.getAttribute('from')).toBe('0')
    expect(anim.getAttribute('to')).toBe('-6')
    expect(anim.getAttribute('dur')).toBe('1s')
    expect(anim.getAttribute('repeatCount')).toBe('indefinite')
  })

  it('reemplaza la animación existente en vez de duplicarla', () => {
    const root = mount(`${SVG_OPEN}<path id="p" d="M0 0 L10 0" stroke-dasharray="4 2"/></svg>`)
    const p = root.querySelector('#p')!
    setDashAnimation(p, '0', '-6', '1s')
    setDashAnimation(p, '0', '-6', '2s')
    expect(p.querySelectorAll('animate')).toHaveLength(1)
    expect(findDashAnimation(p)!.getAttribute('dur')).toBe('2s')
  })

  it('al quitarla conserva un stroke-dasharray que venía en el original', () => {
    const root = mount(`${SVG_OPEN}<path id="p" d="M0 0 L10 0" stroke-dasharray="4 2"/></svg>`)
    const p = root.querySelector('#p')!
    setDashAnimation(p, '0', '-6', '1s')
    expect(clearLineAnimation(p)).toBe(true)
    expect(findDashAnimation(p)).toBeNull()
    expect(p.getAttribute('stroke-dasharray')).toBe('4 2')
  })
})

// ─── Animar / quitar todas ──────────────────────────────────────────────────

describe('animateAllArrows / removeAllDashAnimations', () => {
  it('puntea las flechas continuas según el grosor y deja las puntas sólidas', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a1')}</svg>`)
    expect(animateAllArrows(root)).toBe(1)
    const shaft = root.querySelector('#a1')!
    expect(shaft.getAttribute('stroke-dasharray')).toBe('8 6')
    expect(findDashAnimation(shaft)!.getAttribute('to')).toBe('-14')
    const heads = Array.from(root.querySelectorAll('path')).filter(p => p !== shaft)
    for (const h of heads) {
      expect(h.hasAttribute('stroke-dasharray')).toBe(false)
      expect(findDashAnimation(h)).toBeNull()
    }
  })

  it('respeta el patrón de una flecha que ya era punteada', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a1', 'stroke-dasharray="1.5 7"')}</svg>`)
    animateAllArrows(root)
    const shaft = root.querySelector('#a1')!
    expect(shaft.getAttribute('stroke-dasharray')).toBe('1.5 7')
    expect(findDashAnimation(shaft)!.getAttribute('to')).toBe('-8.5')
  })

  it('es idempotente: animar dos veces no duplica animaciones', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a1')}</svg>`)
    animateAllArrows(root)
    animateAllArrows(root)
    expect(root.querySelectorAll('animate')).toHaveLength(1)
    expect(root.querySelector('#a1')!.getAttribute('stroke-dasharray')).toBe('8 6')
  })

  it('al quitar todo, las flechas continuas vuelven a ser continuas y las punteadas siguen igual', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('continua')}${excalidrawArrow('punteada', 'stroke-dasharray="8 9"')}</svg>`)
    animateAllArrows(root)
    expect(removeAllDashAnimations(root)).toBe(2)
    expect(root.querySelectorAll('animate')).toHaveLength(0)
    expect(root.querySelector('#continua')!.hasAttribute('stroke-dasharray')).toBe(false)
    expect(root.querySelector('#continua')!.hasAttribute('data-fs-orig-dash')).toBe(false)
    expect(root.querySelector('#punteada')!.getAttribute('stroke-dasharray')).toBe('8 9')
  })

  it('en el diagrama real deja el SVG idéntico al original tras animar y quitar', () => {
    const root = mount(excalidrawSample)
    const before = new XMLSerializer().serializeToString(root)
    expect(animateAllArrows(root)).toBe(24)
    expect(root.querySelectorAll('animate')).toHaveLength(24)
    removeAllDashAnimations(root)
    expect(new XMLSerializer().serializeToString(root)).toBe(before)
  })
})
