// ─── Duración del bucle de animación ────────────────────────────────────────

const ANIM_SELECTOR = 'animate, animateTransform, animateColor, animateMotion, set'
const STEP_MS = 10
/** Si el bucle común superara esto, se usa la duración más larga (el bucle tendrá un salto). */
export const MAX_LOOP_MS = 60_000
const DEFAULT_LOOP_MS = 2000

export function parseDurationToMs(raw: string): number {
  const match = raw.trim().match(/^([\d.]+)\s*(ms|s|min|h)?$/i)
  if (!match) return 0
  const num = Number.parseFloat(match[1])
  if (!Number.isFinite(num)) return 0
  switch ((match[2] ?? 's').toLowerCase()) {
    case 'ms':  return num
    case 'min': return num * 60_000
    case 'h':   return num * 3_600_000
    default:    return num * 1000
  }
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b]
  return a
}

export interface LoopInfo {
  /** Duración en la que todas las animaciones vuelven a empezar juntas. */
  durationMs:   number
  hasAnimation: boolean
  /** false si las duraciones no tienen un múltiplo común razonable y el bucle salta. */
  seamless:     boolean
}

/**
 * Duración del bucle completo: el mínimo común múltiplo de las duraciones
 * (0,6 s y 2 s → 6 s). Con solo la más larga, el GIF saltaría al repetirse.
 */
export function loopInfo(root: Element): LoopInfo {
  const nodes = Array.from(root.querySelectorAll(ANIM_SELECTOR))
  const durations = nodes
    .map(n => Math.round(parseDurationToMs(n.getAttribute('dur') ?? '') / STEP_MS))
    .filter(d => d > 0)
  if (durations.length === 0) {
    return { durationMs: DEFAULT_LOOP_MS, hasAnimation: nodes.length > 0, seamless: true }
  }
  let lcm = durations[0]
  for (const d of durations.slice(1)) {
    lcm = (lcm / gcd(lcm, d)) * d
    if (lcm * STEP_MS > MAX_LOOP_MS) {
      return { durationMs: Math.max(...durations) * STEP_MS, hasAnimation: true, seamless: false }
    }
  }
  return { durationMs: lcm * STEP_MS, hasAnimation: true, seamless: true }
}
