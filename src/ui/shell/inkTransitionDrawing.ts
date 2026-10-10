import type { SigilDoc } from '../../core/sigil/types'
import { R } from '../../core/registry'
import { curvesPath } from '../sigil/render'

export const INK_TRANSITION_SECONDS = 13.8
export const inkTransitionPhase = (s: number) => s < 3.35 ? 'overflow' : s < 4.8 ? 'fracture' : s < 6.4 ? 'array' : s < 10.8 ? 'color' : 'return'
export const smooth = (x: number) => { const p = Math.max(0, Math.min(1, x)); return p * p * (3 - 2 * p) }
const COLORS = ['#ff795c', '#dfce76', '#71bfff', '#9bdba8']

/** Rasterize the actual saved geometry once, with a bounded drawing expansion.
 * Neither the vision's colors nor its repetitions enter the economic model. */
export function visionDrawing(doc: SigilDoc, lookup: (id: string) => SigilDoc | undefined) {
  const gold = document.createElement('canvas'), color = document.createElement('canvas')
  gold.width = color.width = gold.height = color.height = 1024
  const a = gold.getContext('2d')!, b = color.getContext('2d')!
  for (const c of [a, b]) { c.translate(512, 512); c.scale(460, -460); c.lineWidth = .0028; c.lineCap = 'round'; c.lineJoin = 'round' }
  a.strokeStyle = '#e7ca88'
  const tint = typeof b.createConicGradient === 'function' ? b.createConicGradient(0, 0, 0) : b.createLinearGradient(-1, -1, 1, 1)
  for (let i = 0; i <= 4; i++) tint.addColorStop(i / 4, COLORS[i % 4])
  b.strokeStyle = tint
  let budget = 6000
  const paint = (d: SigilDoc, depth: number, scale: number) => {
    if (depth > 12 || scale < .003 || budget <= 0) return
    // Draw all local strokes before expanding references, so complex children
    // cannot exhaust the budget before their parent's recognizable outline.
    for (const shape of d.shapes) {
      if (shape.guide || budget-- <= 0) continue
      const geom = R.primitives.get(shape.prim)?.geom(shape.p)
      if (!geom) continue
      const path = new Path2D(curvesPath(geom.curves))
      for (const c of [a, b]) { c.lineWidth = Math.min(.018, .0028 / Math.sqrt(scale)); c.stroke(path) }
    }
    for (const shape of d.shapes) {
      if (shape.guide || budget <= 0) continue
      const nest = R.primitives.get(shape.prim)?.nested?.(shape.p), child = nest && lookup(`d${nest.did}`)
      if (!nest || !child || nest.r <= 0) continue
      for (const c of [a, b]) {
        c.save(); c.translate(nest.c.x, nest.c.y); c.rotate(nest.rot ?? 0); c.scale(nest.r, nest.r * (nest.w ?? 1))
        c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.clip()
      }
      paint(child, depth + 1, scale * nest.r)
      a.restore(); b.restore()
    }
  }
  // The ward is part of the original drawing surface.
  for (const c of [a, b]) { c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.stroke() }
  paint(doc, 0, 1)
  return { gold, color }
}

export interface VisionTarget { x: number; y: number; size: number }
export function drawInkVision(c: CanvasRenderingContext2D, seconds: number, w: number, h: number,
  drawing: ReturnType<typeof visionDrawing>, target: VisionTarget, reduced: boolean) {
  c.clearRect(0, 0, w, h)
  if (reduced) {
    c.fillStyle = `rgba(2,3,8,${Math.sin(Math.PI * Math.min(1, seconds / 1.3))})`
    c.fillRect(0, 0, w, h)
    return
  }
  if (seconds < 3.15) {
    const p = smooth((seconds - 1.2) / 2)
    const edge = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .25, w / 2, h / 2, Math.hypot(w, h) * .55)
    edge.addColorStop(0, 'transparent'); edge.addColorStop(1, `rgba(200,120,65,${p * .38})`)
    c.fillStyle = edge; c.fillRect(0, 0, w, h)
    return
  }
  // The fracture owns the frozen pane. Keep its contrast until pieces fall away;
  // the host already supplies black behind the gaps.
  if (seconds < 4.8) return
  const landing = smooth((seconds - 11.2) / 2.45), dark = 1 - landing
  c.fillStyle = `rgba(2,3,8,${dark})`; c.fillRect(0, 0, w, h)
  const cx = w / 2 + (target.x - w / 2) * landing, cy = h / 2 + (target.y - h / 2) * landing
  const initial = Math.min(w * .64, h * .63, 620), size = initial + (target.size - initial) * landing
  const appear = smooth((seconds - 4.85) / .9), color = smooth((seconds - 6.4) / 3.2)
  const angle = (Math.max(0, seconds - 5.55) * .18 + Math.max(0, seconds - 8) ** 2 * .18) * (1 - landing)
  c.save(); c.translate(cx, cy)
  const halo = c.createRadialGradient(0, 0, size * .08, 0, 0, size * .69)
  halo.addColorStop(0, `rgba(110,140,185,${.12 * appear})`); halo.addColorStop(.55, `rgba(70,90,160,${.12 * appear})`); halo.addColorStop(1, 'transparent')
  c.fillStyle = halo; c.fillRect(-size, -size, size * 2, size * 2)
  const gather = smooth((seconds - 6.4) / 2.5) * (1 - landing)
  if (gather > 0) {
    c.save(); c.globalCompositeOperation = 'lighter'
    const far = Math.hypot(w, h) * .72, twist = 1.2 + smooth((seconds - 8) / 2.6) * 2.4
    for (let i = 0; i < 24; i++) {
      const base = i * Math.PI * 2 / 24 + seconds * .38 + Math.sin(i * 7) * .08
      const gradient = c.createRadialGradient(0, 0, size * .12, 0, 0, far)
      gradient.addColorStop(0, 'transparent'); gradient.addColorStop(.18, COLORS[i % 4]); gradient.addColorStop(.85, COLORS[i % 4]); gradient.addColorStop(1, 'transparent')
      c.strokeStyle = gradient; c.globalAlpha = gather * (.2 + .38 * ((i % 3) / 2)); c.lineWidth = (i % 3 === 0 ? 8 : 2) * (1 + smooth((seconds - 9) / 1.8) * 5)
      c.shadowColor = COLORS[i % 4]; c.shadowBlur = i % 3 === 0 ? 18 : 4
      c.beginPath()
      for (let k = 0; k <= 180; k++) {
        const u = k / 180, r = far * (1 - u) ** 1.45 + size * .04
        const a = base + twist * u * Math.PI * 2
        const x = r * Math.cos(a), y = r * Math.sin(a)
        if (!k) c.moveTo(x, y); else c.lineTo(x, y)
      }
      c.stroke()
    }
    // Bounded motes travel inward rather than filling the screen with noise.
    for (let i = 0; i < 110; i++) {
      const u = (seconds * .12 + i * .618) % 1, r = (1 - u) ** 1.4 * far
      const a = i * 2.399 + seconds * .38 + u * twist * Math.PI * 2
      c.fillStyle = COLORS[i % 4]; c.globalAlpha = gather * Math.sin(u * Math.PI) * .75
      c.beginPath(); c.arc(r * Math.cos(a), r * Math.sin(a), i % 5 ? 1 : 2, 0, Math.PI * 2); c.fill()
    }
    c.restore()
  }
  c.rotate(angle)
  const inkAlpha = appear * (1 - smooth((seconds - 13.35) / .45))
  c.globalAlpha = inkAlpha * (1 - color * .92)
  c.shadowColor = color > .1 ? '#83bbd2' : '#d8ba76'; c.shadowBlur = 9 + color * 18
  c.drawImage(drawing.gold, -size / 2, -size / 2, size, size)
  c.globalAlpha = inkAlpha * color
  c.drawImage(drawing.color, -size / 2, -size / 2, size, size)
  c.restore()
  // A soft, sustained veil at the vortex's peak; no hard white flash.
  const veil = smooth((seconds - 9.9) / .85) * (1 - smooth((seconds - 11.05) / 1.2))
  if (veil > 0) {
    const light = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) * .65)
    light.addColorStop(0, `rgba(206,232,222,${veil})`)
    light.addColorStop(.4, `rgba(83,120,162,${veil})`); light.addColorStop(1, `rgba(26,37,77,${veil})`)
    c.fillStyle = light; c.fillRect(0, 0, w, h)
  }
}
