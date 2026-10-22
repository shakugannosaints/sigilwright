import type { LeyLine, LeyPoint } from '../../core/ley/ley'
import { distance, LEY_RADIUS, makeArc, polar, tangentStroke } from '../../core/ley/geometry'

export interface SpellcraftExample { id: string; points: LeyPoint[]; strokes: LeyLine[] }
const D = Math.PI / 180
const point = (x: number, y: number, i: number): LeyPoint => ({ id: `p${i}`, x, y, gen: true })
const through = (id: string, a: LeyPoint, b: LeyPoint): LeyLine => {
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  return { id, kind: 'segment', a: polar(a, LEY_RADIUS * 1.4, angle + Math.PI), b: polar(b, LEY_RADIUS * 1.4, angle) }
}

function beams(): SpellcraftExample {
  const points = [point(-.44, 0, 0), point(.44, 0, 1), point(0, .44, 2), point(0, -.44, 3)]
  const strokes = [[0, 1], [1, 0], [2, 3], [3, 2]].flatMap(([a, b]) => [1, -1].map(side => tangentStroke(`b${a}${b}${side}`, points[a], points[b], side)!))
  return { id: 'beams', points, strokes }
}
function orbits(): SpellcraftExample {
  const focus = point(-.36, 0, 0), points = [focus]
  for (const r of [.27, .52, .77]) for (const a of [-55 * D, 0, 55 * D]) { const p = polar(focus, r, a); points.push(point(p.x, p.y, points.length)) }
  const strokes = [.27, .52, .77].map((r, i) => makeArc(`o${i}`, focus, r, -80 * D, 160 * D))
  for (let i = 0; i < 3; i++) strokes.push(through(`r${i}`, focus, points[7 + i]))
  return { id: 'orbits', points, strokes }
}
function junctions(): SpellcraftExample {
  const r = .6, x = .3, h = Math.sqrt(r * r - x * x), left = { x: -x, y: 0 }, right = { x, y: 0 }
  const points = [point(0, h, 0), point(0, -h, 1), point(-.9, 0, 2), point(.9, 0, 3)]
  const strokes = [makeArc('j0', left, r, Math.PI / 3 - .2, 2 * Math.PI / 3 + .2), makeArc('j1', left, r, Math.PI, 2 * Math.PI / 3 + .2),
    makeArc('j2', right, r, -2 * Math.PI / 3 - .2, 2 * Math.PI / 3 + .2), makeArc('j3', right, r, 0, 2 * Math.PI / 3 + .2),
    through('j4', points[0], points[1]), through('j5', points[2], points[3]), through('j6', points[2], points[0]), through('j7', points[3], points[1])]
  return { id: 'junctions', points, strokes }
}
function combined(): SpellcraftExample {
  const focus = point(-.35, 0, 0), target = point(.4, 0, 1), points = [focus, target]
  for (const r of [.34, .64]) for (const a of [55 * D, -55 * D]) { const p = polar(focus, r, a); points.push(point(p.x, p.y, points.length)) }
  const radius = distance(target, points[4]), start = Math.atan2(points[4].y - target.y, points[4].x - target.x)
  return { id: 'combined', points, strokes: [tangentStroke('c0', focus, target, 1)!, tangentStroke('c1', focus, target, -1)!,
    makeArc('c2', focus, .34, -78 * D, 156 * D), makeArc('c3', focus, .64, -78 * D, 156 * D),
    through('c4', focus, points[4]), through('c5', focus, points[5]), makeArc('c6', target, radius, start - .17, Math.PI * 2 - 2 * start + .34)] }
}
export const SPELLCRAFT_EXAMPLES = [beams(), orbits(), junctions(), combined()]
