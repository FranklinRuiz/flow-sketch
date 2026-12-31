import { describe, it, expect, afterEach, beforeAll } from 'vitest'
import excalidrawSample from './__fixtures__/excalidraw-arquitectura.svg?raw'
import {
  animateLine,
  animateAllArrows, arrowShaftOf, chainSubpaths,
  removeAllDashAnimations,
  clearLineAnimation,
  findArrowShafts,
  isStrokedOpenLine,
  readAnimOptions,
  hasLineAnimation,
  DEFAULT_ANIM_OPTIONS,
  type AnimOptions,
} from './arrowUtils.ts'

// jsdom no calcula geometría SVG: se simula un largo fijo para el estilo "trazado".
beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, 'getTotalLength', { configurable: true, value: () => 100 })
})

const SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300">'

function mount(svg: string): Element {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = document.importNode(doc.documentElement, true)
  document.body.appendChild(root)
  return root
}

function excalidrawArrow(id: string, extra = ''): string {
  const head = `<g transform="translate(0 0)"><path d="M90 -5 L100 0" stroke="#1e1e1e" stroke-width="2" fill="none"/></g>`
  return `<g stroke-linecap="round">`
    + `<g transform="translate(0 0)"><path id="${id}" d="M0 0 C30 0 60 0 100 0 M1 1 C30 1 60 0 100 0" stroke="#e03131" stroke-width="2" fill="none" ${extra}/></g>`
    + head + head
    + `</g>`
}

const opts = (o: Partial<AnimOptions>): AnimOptions => ({ ...DEFAULT_ANIM_OPTIONS, ...o })
const serialize = (el: Element): string => new XMLSerializer().serializeToString(el)

afterEach(() => { document.body.innerHTML = '' })

// ─── Marcha ─────────────────────────────────────────────────────────────────

describe('estilo marcha', () => {
  it('la velocidad cambia la duración y el sentido invierte el desplazamiento', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    const a = root.querySelector('#a')!
    animateLine(a, opts({ style: 'march', speed: 'fast', reverse: true }))
    const anim = a.querySelector('animate')!
    expect(anim.getAttribute('dur')).toBe('0.3s')
    expect(anim.getAttribute('to')).toBe('14')
    expect(readAnimOptions(a)).toMatchObject({ style: 'march', speed: 'fast', reverse: true })
  })
})

// ─── Trazado ────────────────────────────────────────────────────────────────

describe('estilo trazado', () => {
  it('oculta la línea con un guion del largo total y la dibuja hasta 0', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    const a = root.querySelector('#a')!
    expect(animateLine(a, opts({ style: 'draw' }))).toBe(true)
    expect(a.getAttribute('stroke-dasharray')).toBe('100 100')
    const anim = a.querySelector('animate')!
    expect(anim.getAttribute('values')).toBe('100;100;0;0')
    expect(anim.getAttribute('keyTimes')).toBe('0;0;0.75;1')
  })

  it('en sentido inverso se dibuja desde el final', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    const a = root.querySelector('#a')!
    animateLine(a, opts({ style: 'draw', reverse: true }))
    expect(a.querySelector('animate')!.getAttribute('values')).toBe('-100;-100;0;0')
  })

  it('al quitarla recupera el punteado original', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a', 'stroke-dasharray="8 9"')}</svg>`)
    const a = root.querySelector('#a')!
    animateLine(a, opts({ style: 'draw' }))
    clearLineAnimation(a)
    expect(a.getAttribute('stroke-dasharray')).toBe('8 9')
    expect(a.querySelector('animate')).toBeNull()
  })
})

// ─── Punto viajero ──────────────────────────────────────────────────────────

describe('estilo punto viajero', () => {
  it('agrega un círculo del color del trazo que recorre solo el primer subtrazo', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    const a = root.querySelector('#a')!
    animateLine(a, opts({ style: 'dot' }))
    const dot = a.nextElementSibling!
    expect(dot.tagName).toBe('circle')
    expect(dot.getAttribute('fill')).toBe('#e03131')
    const motion = dot.querySelector('animateMotion')!
    expect(motion.getAttribute('path')).toBe('M0 0 C30 0 60 0 100 0')
    expect(motion.getAttribute('keyPoints')).toBe('0;0;1;1')
    expect(a.hasAttribute('stroke-dasharray')).toBe(false)
    expect(hasLineAnimation(a)).toBe(true)
  })

  it('en sentido inverso recorre de fin a inicio', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    const a = root.querySelector('#a')!
    animateLine(a, opts({ style: 'dot', reverse: true }))
    expect(a.nextElementSibling!.querySelector('animateMotion')!.getAttribute('keyPoints')).toBe('1;1;0;0')
  })

  it('la flecha se sigue detectando con el punto agregado, y re-animar no duplica puntos', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    animateAllArrows(root, opts({ style: 'dot' }))
    expect(findArrowShafts(root).map(e => e.id)).toEqual(['a'])
    animateAllArrows(root, opts({ style: 'dot' }))
    expect(root.querySelectorAll('circle')).toHaveLength(1)
  })

  it('el punto generado no cuenta como línea animable', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    animateLine(root.querySelector('#a')!, opts({ style: 'dot' }))
    expect(isStrokedOpenLine(root.querySelector('circle')!)).toBe(false)
  })
})

// ─── Secuencia ──────────────────────────────────────────────────────────────

describe('arrowShaftOf', () => {
  it('la punta y el punto viajero llevan a su flecha', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}<rect id="caja" width="5" height="5"/></svg>`)
    animateAllArrows(root, opts({ style: 'dot' }))
    const shaft = root.querySelector('#a')!
    const head = shaft.parentElement!.nextElementSibling!.querySelector('path')!
    expect(arrowShaftOf(head)).toBe(shaft)
    expect(arrowShaftOf(root.querySelector('circle')!)).toBe(shaft)
    expect(arrowShaftOf(shaft)).toBe(shaft)
    expect(arrowShaftOf(root.querySelector('#caja')!)).toBeNull()
  })
})

describe('flechas con codos', () => {
  // Como las exporta Excalidraw: un subtrazo por tramo, cada uno repetido.
  const ELBOW = 'M0 0 C0 -5 0 -9 0 -10 M0 0 C0 -5 0 -9 0 -10 M0 -10 C0 -20 6 -20 10 -20 M0 -10 C0 -20 6 -20 10 -20'
  const JOINED = 'M0 0 C0 -5 0 -9 0 -10 L0 -10 C0 -20 6 -20 10 -20'

  it('une los tramos y omite los repetidos', () => {
    expect(chainSubpaths(ELBOW)).toEqual({ d: JOINED, joined: true })
  })

  it('une tramos con inicio ligeramente desviado', () => {
    expect(chainSubpaths('M0 0 L50 1 M0.5 -1 L49 0 M49.5 0.2 L50 40').d).toBe('M0 0 L50 1 L49.5 0.2 L50 40')
  })

  it('no une trazos separados ni toca los comandos relativos', () => {
    expect(chainSubpaths('M0 0 L50 0 M200 0 L300 0')).toEqual({ d: 'M0 0 L50 0', joined: false })
    expect(chainSubpaths('M0 0 l50 0 M50 0 l0 40').joined).toBe(false)
  })

  it('el punto recorre toda la flecha y el trazado restaura el original', () => {
    const root = mount(`${SVG_OPEN}<path id="a" d="${ELBOW}" stroke="#000" fill="none" marker-end="url(#m)"/></svg>`)
    const before = serialize(root)
    animateAllArrows(root, opts({ style: 'dot' }))
    expect(root.querySelector('animateMotion')!.getAttribute('path')).toBe(JOINED)
    animateAllArrows(root, opts({ style: 'draw' }))
    expect(root.querySelector('#a')!.getAttribute('d')).toBe(JOINED)
    removeAllDashAnimations(root)
    expect(serialize(root)).toBe(before)
  })
})

describe('secuencia', () => {
  it('cada flecha se anima en su tramo de un ciclo compartido', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}${excalidrawArrow('b')}${excalidrawArrow('c')}</svg>`)
    expect(animateAllArrows(root, opts({ style: 'draw', sequence: true }))).toBe(3)
    const anims = ['a', 'b', 'c'].map(id => root.querySelector(`#${id} > animate`)!)
    // 3 flechas + 1 tramo de pausa final, de 1,2 s cada uno = ciclo de 4,8 s.
    expect(anims.map(a => a.getAttribute('dur'))).toEqual(['4.8s', '4.8s', '4.8s'])
    expect(anims.map(a => a.getAttribute('keyTimes'))).toEqual([
      '0;0;0.25;1', '0;0.25;0.5;1', '0;0.5;0.75;1',
    ])
  })

  it('el punto solo es visible durante su tramo', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}${excalidrawArrow('b')}</svg>`)
    animateAllArrows(root, opts({ style: 'dot', sequence: true }))
    const opacity = root.querySelectorAll('circle')[1].querySelector('animate')!
    expect(opacity.getAttribute('values')).toBe('0;1;0;0')
    expect(opacity.getAttribute('keyTimes')).toBe('0;0.3333;0.6667;1')
    expect(opacity.getAttribute('calcMode')).toBe('discrete')
  })

  it('la marcha ignora la secuencia', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}${excalidrawArrow('b')}</svg>`)
    animateAllArrows(root, opts({ style: 'march', sequence: true }))
    expect(root.querySelector('#b > animate')!.getAttribute('dur')).toBe('0.6s')
  })
})

// ─── Quitar todo ────────────────────────────────────────────────────────────

describe('quitar todas las animaciones', () => {
  for (const style of ['march', 'draw', 'dot'] as const) {
    it(`deja el diagrama real idéntico al original (${style}, en secuencia)`, () => {
      const root = mount(excalidrawSample)
      const before = serialize(root)
      expect(animateAllArrows(root, opts({ style, sequence: true, reverse: true }))).toBe(24)
      expect(serialize(root)).not.toBe(before)
      removeAllDashAnimations(root)
      expect(serialize(root)).toBe(before)
    })
  }

  it('cambiar de estilo reemplaza la animación anterior sin dejar restos', () => {
    const root = mount(`${SVG_OPEN}${excalidrawArrow('a')}</svg>`)
    const before = serialize(root)
    animateAllArrows(root, opts({ style: 'dot' }))
    animateAllArrows(root, opts({ style: 'draw' }))
    animateAllArrows(root, opts({ style: 'march' }))
    expect(root.querySelectorAll('circle')).toHaveLength(0)
    expect(root.querySelectorAll('animate')).toHaveLength(1)
    removeAllDashAnimations(root)
    expect(serialize(root)).toBe(before)
  })
})
