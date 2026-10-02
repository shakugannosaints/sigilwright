import { addShape } from '../../core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'
import legacy from './albumPresets.json'

const PI = Math.PI
const circle = (d: SigilDoc, cx: number, cy: number, r: number) => addShape(d, 'circle', { cx, cy, r }).doc

/** Small, repeatable reference constructions for calibration and the hidden test input. */
export function graduationHex(depth = 4, radius = 0.9, ratio = 0.5, rotation = 0): SigilDoc {
  let d = emptyDoc()
  const rings = new Set<number>()
  for (let i = 0; i < depth; i++) {
    const R = radius * ratio ** i
    for (const rot of [PI / 2 + rotation, PI / 2 + PI / 3 + rotation]) d = addShape(d, 'tri', { cx: 0, cy: 0, R, rot }).doc
    for (const r of [R, R / 2]) {
      const key = Math.round(r * 1e9)
      if (!rings.has(key)) { rings.add(key); d = circle(d, 0, 0, r) }
    }
  }
  return d
}

/** Geometric incircles/circumcircles of isosceles triangles, drawn with ordinary circles. */
function dressTriangles(doc: SigilDoc): SigilDoc {
  let d = doc
  for (const s of doc.shapes.filter(s => s.prim === 'itri')) {
    const { ax, ay, rot, h, w } = s.p, dx = Math.cos(rot), dy = Math.sin(rot)
    const r = h * w / (w + Math.hypot(h, w)), ic = h - r
    d = circle(d, ax + dx * ic, ay + dy * ic, r)
    const R = (h * h + w * w) / (2 * h), cx = ax + dx * R, cy = ay + dy * R
    if (Math.hypot(cx, cy) + R <= 1.00001) d = circle(d, cx, cy, R)
  }
  return d
}

export function graduationSamples(child: number): { slot: number; name: string; doc: SigilDoc }[] {
  let vesica = graduationHex(4, 0.29)
  vesica = circle(circle(circle(vesica, -0.32, 0, 0.64), 0.32, 0, 0.64), 0, 0, 0.31)

  let nest = addShape(emptyDoc(), 'sub', { did: child, cx: 0, cy: 0, r: 0.6, rot: 0 }).doc
  let curves = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.98, rot: PI / 2, n: 6 }).doc
  for (let i = 0; i < 6; i++) {
    const rot = PI / 2 + i * PI / 3, nx = 0.82 * Math.cos(rot), ny = 0.82 * Math.sin(rot)
    nest = addShape(nest, 'tri', { cx: nx, cy: ny, R: 0.13, rot }).doc
    nest = circle(nest, nx, ny, 0.13)
    const cx = 0.74 * Math.cos(rot), cy = 0.74 * Math.sin(rot)
    curves = addShape(curves, 'tri', { cx, cy, R: 0.14, rot }).doc
    for (const r of [0.07, 0.14, 0.18]) curves = circle(curves, cx, cy, r)
  }

  let concur = emptyDoc()
  for (let i = 0; i < 3; i++) {
    const turn = i * PI * 2 / 3
    for (const [ay0, rot0, h0, w0] of [[0.6, -PI / 2, 1.2, 0.6], [-0.6, PI / 2, 1.2, 0.6], [0.45, -PI / 2, 0.45, 0.3]]) {
      const ay = ay0 * 0.8
      concur = addShape(concur, 'itri', { ax: -ay * Math.sin(turn), ay: ay * Math.cos(turn), rot: rot0 + turn, h: h0 * 0.8, w: w0 * 0.8 }).doc
    }
  }
  concur = dressTriangles(concur)
  const yantraBase = JSON.parse(JSON.stringify(legacy.works[0].doc)) as SigilDoc
  yantraBase.shapes = yantraBase.shapes.filter(s => s.prim === 'itri')
  let yantra = dressTriangles(yantraBase)
  yantra = addShape(yantra, 'sub', { did: child, cx: 0, cy: -0.12, r: 0.18, rot: 0 }).doc
  return [
    { slot: 0, name: '内切六芒阵', doc: graduationHex() },
    { slot: 1, name: '谐比六芒阵', doc: graduationHex(5, 0.88, 1 / Math.SQRT2, 0.12) },
    { slot: 2, name: '双鱼六芒阵', doc: vesica },
    { slot: 3, name: '六环同调阵', doc: nest },
    { slot: 4, name: '六瓣曲线阵', doc: curves },
    { slot: 5, name: '三旋共点阵', doc: concur },
    { slot: 6, name: '明点室利耶陀罗', doc: yantra },
  ]
}
