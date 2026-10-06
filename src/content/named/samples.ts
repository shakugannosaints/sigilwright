import { R } from '../../core/registry'
import { addShape } from '../../core/sigil/ops'
import { emptyDoc, type Params, type SigilDoc } from '../../core/sigil/types'
import { PHI } from '../primitives/curves'
import { yantraDoc } from '../../../tools/simulator/yantra'

// Example constructions of the major named figures: the atlas draws these once a figure is found,
// and tests check each one is recognised.
const P = Math.PI
type D = SigilDoc
const add = (d: D, prim: string, p: Params): D => addShape(d, prim, p).doc
const ngon = (d: D, prim: string, cx: number, cy: number, R_: number, rot = P / 2, extra: Params = {}) => add(d, prim, { cx, cy, R: R_, rot, ...extra })

const SAMPLES: Record<string, () => SigilDoc> = {
  'named.seed': () => {
    let d = add(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.33 })
    for (let i = 0; i < 6; i++) { const a = P / 2 + (i * P) / 3; d = add(d, 'circle', { cx: 0.33 * Math.cos(a), cy: 0.33 * Math.sin(a), r: 0.33 }) }
    return d
  },
  'named.hexagram': () => {
    let d = ngon(emptyDoc(), 'tri', 0, 0, 0.9)
    d = ngon(d, 'tri', 0, 0, 0.9, -P / 2)
    d = add(d, 'circle', { cx: 0, cy: 0, r: 0.9 })
    return add(d, 'circle', { cx: 0, cy: 0, r: 0.45 })
  },
  'named.flower': () => {
    let d = emptyDoc()
    const r = 0.3
    const pts: [number, number][] = [[0, 0]]
    for (let i = 0; i < 6; i++) {
      const a = (2 * P * i) / 6, b = a + P / 6
      pts.push([r * Math.cos(a), r * Math.sin(a)], [2 * r * Math.cos(a), 2 * r * Math.sin(a)], [Math.sqrt(3) * r * Math.cos(b), Math.sqrt(3) * r * Math.sin(b)])
    }
    for (const [x, y] of pts) d = add(d, 'circle', { cx: x, cy: y, r })
    return d
  },
  'named.golden': () => {
    let d = ngon(emptyDoc(), 'pent', 0, 0, 0.85)
    d = ngon(d, 'star', 0, 0, 0.85, P / 2, { n: 5, k: 2 })
    return ngon(d, 'pent', 0, 0, (0.85 * Math.cos((2 * P) / 5)) / Math.cos(P / 5), P / 2 + P / 5)
  },
  'named.reuleaux': () => {
    const R_ = 0.55
    let d = ngon(emptyDoc(), 'tri', 0, 0, R_)
    const vs = [0, 1, 2].map(i => ({ x: R_ * Math.cos(P / 2 + (i * 2 * P) / 3), y: R_ * Math.sin(P / 2 + (i * 2 * P) / 3) }))
    const sag = R_ * Math.sqrt(3) * (1 - Math.cos(P / 6))
    for (let i = 0; i < 3; i++) {
      const v = vs[i], p = vs[(i + 1) % 3], q = vs[(i + 2) % 3]
      const u = { x: q.x - p.x, y: q.y - p.y }, n = { x: -u.y, y: u.x }
      const m = { x: (p.x + q.x) / 2 - v.x, y: (p.y + q.y) / 2 - v.y }
      d = add(d, 'arc', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, h: n.x * m.x + n.y * m.y > 0 ? sag : -sag })
    }
    return d
  },
  'named.trefoil': () => {
    let d = add(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.9, rot: P / 2, n: 3 })
    for (let i = 0; i < 3; i++) { const a = P / 2 + (i * 2 * P) / 3; d = ngon(d, 'tri', 0.55 * Math.cos(a), 0.55 * Math.sin(a), 0.1, a) }
    return d
  },
  'named.sequence': () => {
    const q = 8, Rs = 0.85, rot = 0
    let d = add(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: Rs, rot, q, w: 1 })
    for (let j = 0; j < 5; j++) {
      const th = (q * P) / 2 - (j * P) / 2, rho = Rs * PHI ** -j
      // Keep the smallest member above the live 0.02 precision floor.
      d = ngon(d, 'tri', rho * Math.cos(rot + th), rho * Math.sin(rot + th), 0.15 * PHI ** -j)
    }
    return d
  },
  'named.yantra': () => yantraDoc(),
}
for (const [id, f] of Object.entries(SAMPLES)) {
  const n = R.named.get(id)
  if (n && !n.sample) n.sample = f
}
