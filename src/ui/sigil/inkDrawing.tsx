import type { ShapeDef, SigilDoc } from '../../core/sigil/types'
import { shapePaths, pathPoint } from '../../core/ink/paths'
import { pigmentColor } from '../../core/ink/pigment'
import type { PaintPath } from './tile-plan'

export function coloredPaths(shape: ShapeDef): PaintPath[] {
  if (!shape.ink?.length) return []
  const out: PaintPath[] = []
  for (const band of shape.ink) for (const path of shapePaths(shape)) {
    const lo = Math.max(band.from, path.offset / path.total), hi = Math.min(band.to, (path.offset + path.length) / path.total)
    if (!(hi > lo)) continue
    const from = (lo * path.total - path.offset) / path.length, to = (hi * path.total - path.offset) / path.length
    const a = pathPoint(path, from), b = pathPoint(path, to)
    let d = `M${a.x},${a.y}`
    if (path.curve.t === 'circle') {
      const r = path.curve.r, mid = pathPoint(path, (from + to) / 2)
      d += ` A${r},${r} 0 0,1 ${mid.x},${mid.y} A${r},${r} 0 0,1 ${b.x},${b.y}`
    } else d += ` L${b.x},${b.y}`
    out.push({ d, fade: null, ink: pigmentColor(band.amounts), opacity: 1, width: 1.9 })
  }
  return out
}
export function InkOverlay({ doc, stroke = 1, scaling = false }: { doc: SigilDoc; stroke?: number; scaling?: boolean }) {
  return <g data-ink-overlay pointerEvents="none" fill="none">{doc.shapes.flatMap((s, i) => coloredPaths(s).map((p, j) => <path key={`${i}:${j}`} d={p.d} stroke={p.ink} strokeWidth={1.9 * stroke} vectorEffect={scaling ? undefined : 'non-scaling-stroke'} />))}</g>
}
