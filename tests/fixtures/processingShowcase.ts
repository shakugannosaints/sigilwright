import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { paintInterval } from '../../src/core/ink/pigment'
import { shapePaths } from '../../src/core/ink/paths'
import type { InkId } from '../../src/core/ink/types'
import { coat, route } from './processingExamples'

export const ring = (doc: SigilDoc, r: number, cx = 0, cy = 0) => addShape(doc, 'circle', { cx, cy, r }).doc
export function orbit(n: number, distance: number, radius: number, center = 0, rim = .96): SigilDoc {
  let doc = ring(emptyDoc(), rim)
  if (center) doc = ring(doc, center)
  for (let i = 0; i < n; i++) {
    const angle = Math.PI / 2 + i * 2 * Math.PI / n
    doc = ring(doc, radius, distance * Math.cos(angle), distance * Math.sin(angle))
  }
  return doc
}
export function concentric(n: number, inner = .3): SigilDoc {
  let doc = emptyDoc()
  for (let i = 0; i < n; i++) doc = ring(doc, .96 - i * (.96 - inner) / Math.max(1, n - 1))
  return doc
}
export function starSeal(R: number, inner: number, outerInner = 0, satellites = false): SigilDoc {
  let doc = ring(emptyDoc(), .96)
  if (outerInner) doc = ring(doc, outerInner)
  for (const rot of [Math.PI / 2, Math.PI / 2 + Math.PI / 3]) doc = addShape(doc, 'tri', { cx: 0, cy: 0, R, rot }).doc
  if (inner) doc = ring(doc, inner)
  if (satellites) for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 3
    doc = ring(doc, .07, .84 * Math.cos(angle), .84 * Math.sin(angle))
  }
  return doc
}
export function wheel(n: number, radii: number[], amount = 220, mixed = false): SigilDoc {
  let doc = ring(emptyDoc(), .96)
  for (const r of radii) doc = ring(doc, r)
  for (let i = 0; i < n; i++) {
    const angle = i * 2 * Math.PI / n
    doc = route(doc, [[0, 0], [.96 * Math.cos(angle), .96 * Math.sin(angle)]])
  }
  if (mixed) return coat(doc, amount, 'steam')
  const lengths = doc.shapes.map(s => shapePaths(s)[0]!.total), total = lengths.reduce((a, b) => a + b, 0)
  const fraction = Math.min(1, amount * .1 / total)
  // Divide the same fixed budget by actual path length, including mixed spokes.
  return { ...doc, shapes: doc.shapes.map((s, i) => {
    if (i > radii.length) return paintInterval(s, (1 - fraction) / 2, (1 + fraction) / 2, { steam: amount * lengths[i] / total })
    for (let j = 0; j < n; j++) s = paintInterval(s, (j + (1 - fraction) / 2) / n, (j + (1 + fraction) / 2) / n, { [j % 2 ? 'water' : 'fire']: amount * lengths[i] / total / n })
    return s
  }) }
}
export function grid(n: number, radius: number, spacing: number): SigilDoc {
  let doc = ring(emptyDoc(), .96)
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    const cx = (x - (n - 1) / 2) * spacing, cy = (y - (n - 1) / 2) * spacing
    if (Math.hypot(cx, cy) + radius < .955) doc = ring(doc, radius, cx, cy)
  }
  return doc
}

/** Distribute a legal fixed budget in matching local directions. Unlike a
 * one-sided sweep, partial coverage retains the intended radial color rhythm. */
export function radialCoat(doc: SigilDoc, n: number, amount = 220, color: InkId = 'fire'): SigilDoc {
  const lengths = doc.shapes.map(s => shapePaths(s)[0]?.total ?? 0), total = lengths.reduce((a, b) => a + b, 0)
  const fraction = Math.min(1, amount * .1 / total)
  return { ...doc, shapes: doc.shapes.map((original, i) => {
    let s = original
    const band = (center: number, width: number, dose: number) => {
      const from = ((center - width / 2) % 1 + 1) % 1, to = from + width
      if (to <= 1) s = paintInterval(s, from, to, { [color]: dose })
      else {
        s = paintInterval(s, from, 1, { [color]: dose * (1 - from) / width })
        s = paintInterval(s, 0, to - 1, { [color]: dose * (to - 1) / width })
      }
    }
    const dose = amount * lengths[i] / total
    if (s.prim !== 'circle') return paintInterval(s, 0, fraction, { [color]: dose })
    if (Math.hypot(s.p.cx, s.p.cy) < 1e-9) for (let j = 0; j < n; j++) band(.25 + j / n, fraction / n, dose / n)
    else band(Math.atan2(s.p.cy, s.p.cx) / (2 * Math.PI), fraction, dose)
    return s
  }) }
}

/** Two ingredient domains separated by one real mixed-colored diameter. */
export function bilateral(doc: SigilDoc, amount = 220, mixed = false): SigilDoc {
  doc = route(doc, [[0, -.96], [0, .96]])
  if (mixed) return coat(doc, amount, 'steam')
  const lengths = doc.shapes.map(s => shapePaths(s)[0]!.total), total = lengths.reduce((a, b) => a + b, 0)
  const fraction = Math.min(1, amount * .1 / total)
  return { ...doc, shapes: doc.shapes.map((s, i) => {
    const dose = amount * lengths[i] / total
    if (s.prim !== 'circle') return paintInterval(s, (1 - fraction) / 2, (1 + fraction) / 2, { steam: dose })
    const cuts = [0, 1]
    if (Math.abs(s.p.cx) < s.p.r - 1e-9) {
      const t = Math.acos(-s.p.cx / s.p.r) / (2 * Math.PI)
      cuts.push(t, 1 - t)
    }
    cuts.sort((a, b) => a - b)
    for (let j = 1; j < cuts.length; j++) {
      const center = (cuts[j - 1] + cuts[j]) / 2, width = cuts[j] - cuts[j - 1]
      const color = s.p.cx + s.p.r * Math.cos(center * 2 * Math.PI) >= 0 ? 'fire' : 'water'
      s = paintInterval(s, center - width * fraction / 2, center + width * fraction / 2, { [color]: dose * width })
    }
    return s
  }) }
}

export interface ProcessingShowcase {
  name: string; recipe: InkId; doc: SigilDoc; role: 'scheme' | 'control'
}
export function processingShowcase(amount = 220): Record<string, ProcessingShowcase> {
  const flower = orbit(6, .48, .48)
  const distorted = { ...flower, shapes: flower.shapes.map((s, i) => i === 1 ? { ...s, p: {
    ...s.p, cx: .48 * Math.cos(Math.PI / 2 + .09), cy: .48 * Math.sin(Math.PI / 2 + .09),
  } } : s) }
  const petals = orbit(6, .4, .4)
  const scheme = (name: string, doc: SigilDoc, recipe: InkId = 'fire', role: ProcessingShowcase['role'] = 'scheme'): ProcessingShowcase => ({ name, doc, recipe, role })
  return {
    'show-single': scheme('对照·同尺寸单环', coat(ring(emptyDoc(), .96), amount), 'fire', 'control'),
    'show-rings': scheme('三重环印', coat(concentric(3), amount)),
    'show-quatrefoil': scheme('四叶交叠', radialCoat(orbit(4, .4, .56), 4, amount)),
    'show-flower': scheme('六瓣星莲', radialCoat(flower, 6, amount)),
    'show-star': scheme('双环六芒', radialCoat(starSeal(.72, 0, .88), 6, amount)),
    'show-steam': scheme('两仪汽墨', wheel(2, [], amount), 'steam'),
    'show-steam-flat': scheme('对照·两仪同色', wheel(2, [], amount, true), 'steam', 'control'),
    'show-flower-bare': scheme('对照·星莲无墨', flower, 'fire', 'control'),
    'show-flower-skew': scheme('对照·星莲错位', radialCoat(distorted, 6, amount), 'fire', 'control'),
    'show-collapse': scheme('反例·密集大圆', radialCoat(orbit(16, .02, .94), 16, amount), 'fire', 'control'),
    'show-grid': scheme('对照·圆点棋盘', coat(grid(7, .08, .23), amount), 'fire', 'control'),
    'show-bilateral': scheme('双色花纹汽墨', bilateral(petals, amount), 'steam'),
    'show-bilateral-flat': scheme('对照·花纹同色', bilateral(petals, amount, true), 'steam', 'control'),
  }
}
