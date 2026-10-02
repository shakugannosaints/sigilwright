import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import type { ShapeDef, SigilDoc } from '../../src/core/sigil/types'
const shape = (seq: number, prim: string, p: Record<string, number>): ShapeDef => ({ id: `s${seq}`, seq, prim, p })
const doc = (shapes: ShapeDef[]): SigilDoc => ({ shapes, nextSeq: shapes.length + 1 })

/** Same eccentric/rotated three-level pattern used by the quality proposal. */
export function nestedPattern(rotations = 2, rays = false) {
  const g = new Game()
  g.state.ward = 6
  g.state.research.push(...R.research.all().map(r => r.id))
  g.state.upgrades['a.depth'] = 2; g.state.upgrades['rw.depth'] = 1; g.state.stars.push('s3.depth')
  for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
  g.invalidate()
  const leaf = doc([
    shape(1, 'tri', { cx: 0, cy: 0, R: .82, rot: Math.PI / 2 }),
    shape(2, 'tri', { cx: 0, cy: 0, R: .82, rot: Math.PI / 2 + Math.PI / 3 }),
    shape(3, 'circle', { cx: 0, cy: 0, r: .82 }),
    shape(4, 'circle', { cx: 0, cy: 0, r: .41 }),
    shape(5, 'hex', { cx: 0, cy: 0, R: .58, rot: Math.PI / 6 }),
    shape(6, 'star', { cx: 0, cy: 0, R: .52, rot: Math.PI / 2, n: 5, k: 2 }),
    ...(rays ? [shape(7, 'ray', { x: .2, y: -.1, a: .7 }), shape(8, 'ray', { x: 1.3, y: 0, a: .1 })] : []),
  ])
  const ids = [g.createDesign('隔离基础阵', leaf)]
  for (let level = 1; level <= 3; level++) {
    const did = Number(ids.at(-1)!.slice(1)), shapes: ShapeDef[] = []
    for (let i = 0; i < 6; i++) for (let j = 0; j < rotations; j++) {
      const a = Math.PI / 2 + i * Math.PI / 3, offset = .6 - .012 * (j % 3)
      shapes.push(shape(shapes.length + 1, 'sub', { did, cx: offset * Math.cos(a), cy: offset * Math.sin(a), r: .34 + .045 * (j % 5), rot: a + j * Math.PI / (rotations * 2) + level * .09 }))
    }
    for (let j = 0; j < rotations; j++) shapes.push(shape(shapes.length + 1, 'sub', { did, cx: 0, cy: 0, r: .76 - .02 * j, rot: j * Math.PI / (rotations * 3) }))
    ids.push(g.createDesign(`隔离嵌套第${level}层`, doc(shapes)))
  }
  return { g, id: ids.at(-1)!, ids, leaf }
}
