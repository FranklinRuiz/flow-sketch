import GIF from 'gif.js'
import gifWorkerUrl from 'gif.js/dist/gif.worker.js?url'
import {
  Output, BufferTarget, CanvasSource, Mp4OutputFormat, WebMOutputFormat, QUALITY_HIGH, canEncodeVideo,
} from 'mediabunny'
import { naturalSize } from './svgUtils.ts'
import { parseDurationToMs } from './timing.ts'

export type ExportFormat = 'gif' | 'webm' | 'mp4'

export const FORMAT_LABELS: Record<ExportFormat, string> = { gif: 'GIF', webm: 'WebM (video)', mp4: 'MP4 (video)' }
const VIDEO_CODEC = { webm: 'vp9', mp4: 'avc' } as const
const MIME: Record<ExportFormat, string> = { gif: 'image/gif', webm: 'video/webm', mp4: 'video/mp4' }

export interface ExportOptions {
  format:      ExportFormat
  durationMs:  number
  fps:         number
  scale:       number
  /** Solo GIF: los píxeles transparentes del dibujo quedan transparentes. */
  transparent: boolean
  onProgress?: (ratio: number) => void
}

// ─── Tamaño ─────────────────────────────────────────────────────────────────

export function outputSize(root: Element, scale: number, format: ExportFormat): { width: number; height: number } {
  const { w, h } = naturalSize(root)
  let width  = Math.max(1, Math.round(w * scale))
  let height = Math.max(1, Math.round(h * scale))
  // Los códecs de video trabajan con dimensiones pares.
  if (format !== 'gif') { width += width % 2; height += height % 2 }
  return { width, height }
}

/** Formatos de video que este navegador puede codificar con ese tamaño. */
export async function supportedVideoFormats(width: number, height: number): Promise<ExportFormat[]> {
  const out: ExportFormat[] = []
  for (const f of ['webm', 'mp4'] as const) {
    try { if (await canEncodeVideo(VIDEO_CODEC[f], { width, height })) out.push(f) } catch { /* no soportado */ }
  }
  return out
}

// ─── Frames ─────────────────────────────────────────────────────────────────
// Para obtener el dibujo en el instante t, cada animación del clon se adelanta
// t segundos (begin = begin original − t). Al rasterizarlo como imagen, el
// navegador lo dibuja en su tiempo 0, que es justo el instante t de la
// animación. Funciona con cualquier animación SMIL: marcha, trazado,
// animateMotion (punto viajero), opacidad, transformaciones…

const ANIM_SELECTOR = 'animate, animateTransform, animateColor, animateMotion, set'
const PLAIN_OFFSET = /^-?[\d.]+\s*(ms|s|min|h)?$/i

function shiftedBegin(begin: string | null, tSec: number): string | null {
  const raw = (begin ?? '0').trim()
  if (!PLAIN_OFFSET.test(raw)) return null // begin por evento o lista: se deja como está
  const negative = raw.startsWith('-')
  const ms = parseDurationToMs(negative ? raw.slice(1) : raw) * (negative ? -1 : 1)
  return `${Math.round((ms / 1000 - tSec) * 1000) / 1000}s`
}

/** El rectángulo de fondo que agrega Excalidraw al exportar (primer hijo que cubre todo el viewBox). */
function backgroundRect(svg: Element): Element | null {
  const { w, h } = naturalSize(svg)
  const first = Array.from(svg.children).find(c => c.tagName === 'rect')
  if (!first) return null
  const n = (a: string): number => Number.parseFloat(first.getAttribute(a) ?? 'NaN')
  return n('x') === 0 && n('y') === 0 && Math.abs(n('width') - w) < 1 && Math.abs(n('height') - h) < 1 ? first : null
}

export function frameMarkup(root: Element, tSec: number, transparent: boolean): string {
  const { w, h } = naturalSize(root)
  const clone = root.cloneNode(true) as Element
  clone.setAttribute('width', String(w))
  clone.setAttribute('height', String(h))
  if (transparent) backgroundRect(clone)?.remove()
  clone.querySelectorAll(ANIM_SELECTOR).forEach(anim => {
    const begin = shiftedBegin(anim.getAttribute('begin'), tSec)
    if (begin) anim.setAttribute('begin', begin)
  })
  return new XMLSerializer().serializeToString(clone)
}

function loadImage(markup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload  = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo renderizar un frame de la animación.'))
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
  })
}

const KEY_COLOR = 0xff00fe // color clave del GIF transparente (improbable en un diagrama)

async function drawFrame(
  ctx: CanvasRenderingContext2D, root: Element, tSec: number, transparent: boolean,
): Promise<void> {
  const { width, height } = ctx.canvas
  const img = await loadImage(frameMarkup(root, tSec, transparent))
  ctx.clearRect(0, 0, width, height)
  if (!transparent) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.drawImage(img, 0, 0, width, height)
  if (transparent) {
    // El GIF solo admite transparencia total: los píxeles semitransparentes se
    // vuelven opacos o el color clave, sin halos de color en los bordes.
    const data = ctx.getImageData(0, 0, width, height)
    const px = data.data
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) {
        px[i] = (KEY_COLOR >> 16) & 255; px[i + 1] = (KEY_COLOR >> 8) & 255; px[i + 2] = KEY_COLOR & 255
      }
      px[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
  }
}

// ─── Exportación ────────────────────────────────────────────────────────────

export async function exportAnimation(root: Element, options: ExportOptions): Promise<Blob> {
  const { format, durationMs, fps, scale, onProgress } = options
  const transparent = format === 'gif' && options.transparent
  const { width, height } = outputSize(root, scale, format)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: transparent })
  if (!ctx) throw new Error('No se pudo crear el contexto 2D del canvas.')

  const frameCount = Math.max(1, Math.round((durationMs / 1000) * fps))
  const at = (i: number): number => (i / frameCount) * (durationMs / 1000)

  if (format === 'gif') {
    const gif = new GIF({
      workers: Math.min(4, navigator.hardwareConcurrency || 2),
      quality: 8,
      width,
      height,
      workerScript: gifWorkerUrl,
      repeat: 0,
      ...(transparent ? { transparent: KEY_COLOR } : {}),
    })
    const delay = Math.max(20, Math.round(1000 / fps))
    for (let i = 0; i < frameCount; i++) {
      await drawFrame(ctx, root, at(i), transparent)
      gif.addFrame(ctx, { copy: true, delay })
      onProgress?.(((i + 1) / frameCount) * 0.6)
    }
    return new Promise<Blob>((resolve, reject) => {
      gif.on('progress', p => onProgress?.(0.6 + p * 0.4))
      gif.on('finished', blob => resolve(blob))
      gif.on('abort', () => reject(new Error('La exportación fue abortada.')))
      gif.render()
    })
  }

  const target = new BufferTarget()
  const output = new Output({ format: format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(), target })
  const source = new CanvasSource(canvas, { codec: VIDEO_CODEC[format], quality: QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: fps })
  await output.start()
  for (let i = 0; i < frameCount; i++) {
    await drawFrame(ctx, root, at(i), false)
    await source.add(i / fps, 1 / fps)
    onProgress?.((i + 1) / frameCount * 0.95)
  }
  await output.finalize()
  onProgress?.(1)
  if (!target.buffer) throw new Error('No se pudo generar el video.')
  return new Blob([target.buffer], { type: MIME[format] })
}
