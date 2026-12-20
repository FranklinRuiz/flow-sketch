import { describe, it, expect } from 'vitest'
import { loopInfo, parseDurationToMs, MAX_LOOP_MS } from './timing.ts'
import { parseSVGString, sanitizeSVG } from './svgUtils.ts'
import { frameMarkup } from './animationExport.ts'

const svgWith = (inner: string): Element =>
  new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">${inner}</svg>`, 'image/svg+xml').documentElement

const anim = (dur: string, extra = ''): string =>
  `<path d="M0 0 L10 0"><animate attributeName="stroke-dashoffset" from="0" to="-10" dur="${dur}" ${extra}/></path>`

// ─── Duración del bucle ─────────────────────────────────────────────────────

describe('parseDurationToMs', () => {
  it('entiende s, ms, min y segundos sin unidad', () => {
    expect(parseDurationToMs('0.6s')).toBe(600)
    expect(parseDurationToMs('250ms')).toBe(250)
    expect(parseDurationToMs('1min')).toBe(60_000)
    expect(parseDurationToMs('2')).toBe(2000)
    expect(parseDurationToMs('indefinite')).toBe(0)
  })
})

describe('loopInfo', () => {
  it('usa el mínimo común múltiplo para que el bucle no salte', () => {
    expect(loopInfo(svgWith(anim('0.6s') + anim('2s')))).toEqual({ durationMs: 6000, hasAnimation: true, seamless: true })
  })

  it('con una sola duración, el bucle es esa duración', () => {
    expect(loopInfo(svgWith(anim('0.6s') + anim('0.6s'))).durationMs).toBe(600)
  })

  it('si el múltiplo común es enorme, usa la más larga y avisa que salta', () => {
    const info = loopInfo(svgWith(anim('0.61s') + anim('0.67s') + anim('0.71s') + anim('0.73s')))
    expect(info.seamless).toBe(false)
    expect(info.durationMs).toBe(730)
    expect(info.durationMs).toBeLessThanOrEqual(MAX_LOOP_MS)
  })

  it('sin animaciones devuelve la duración por defecto', () => {
    expect(loopInfo(svgWith('<rect width="10" height="10"/>'))).toMatchObject({ hasAnimation: false, seamless: true })
  })
})

// ─── Frames de exportación ──────────────────────────────────────────────────

describe('frameMarkup', () => {
  it('adelanta cada animación t segundos para dibujar ese instante', () => {
    const root = svgWith(anim('2s') + anim('1s', 'begin="0.5s"'))
    const out = new DOMParser().parseFromString(frameMarkup(root, 1.25, false), 'image/svg+xml')
    const begins = Array.from(out.querySelectorAll('animate')).map(a => a.getAttribute('begin'))
    expect(begins).toEqual(['-1.25s', '-0.75s'])
  })

  it('no toca los begin por evento y no modifica el original', () => {
    const root = svgWith(anim('1s', 'begin="click"'))
    frameMarkup(root, 1, false)
    expect(frameMarkup(root, 1, false)).toContain('begin="click"')
    expect(root.querySelector('animate')!.hasAttribute('begin')).toBe(true)
    expect(root.querySelector('animate')!.getAttribute('begin')).toBe('click')
  })

  it('con fondo transparente quita el rectángulo de fondo de Excalidraw', () => {
    const root = svgWith('<rect x="0" y="0" width="100" height="50" fill="#ffffff"/><rect x="10" y="10" width="20" height="20" fill="red"/>')
    const out = new DOMParser().parseFromString(frameMarkup(root, 0, true), 'image/svg+xml')
    expect(Array.from(out.querySelectorAll('rect')).map(r => r.getAttribute('fill'))).toEqual(['red'])
  })
})

// ─── Limpieza de SVG ────────────────────────────────────────────────────────

describe('sanitizeSVG', () => {
  it('quita scripts, manejadores on*, URLs javascript: y HTML embebido', () => {
    const root = svgWith(`
      <script>alert(1)</script>
      <rect id="r" width="10" height="10" onclick="alert(2)" onload="x()"/>
      <a id="a" href=" java\tscript:alert(3)"><text>link</text></a>
      <a id="ok" href="https://excalidraw.com"><text>ok</text></a>
      <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">html</div></foreignObject>`)
    expect(sanitizeSVG(root)).toBe(5)
    expect(root.querySelector('script')).toBeNull()
    expect(root.querySelector('foreignObject')).toBeNull()
    expect(root.querySelector('#r')!.getAttributeNames()).toEqual(['id', 'width', 'height'])
    expect(root.querySelector('#a')!.hasAttribute('href')).toBe(false)
    expect(root.querySelector('#ok')!.getAttribute('href')).toBe('https://excalidraw.com')
  })

  it('se aplica al importar y conserva los diagramas normales', () => {
    const result = parseSVGString('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><path d="M0 0" stroke="#000"/></svg>')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.root.hasAttribute('onload')).toBe(false)
      expect(result.root.querySelector('path')!.getAttribute('stroke')).toBe('#000')
    }
  })
})
