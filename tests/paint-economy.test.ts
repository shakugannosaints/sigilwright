import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import graduation from '../src/content/migrations/graduation-v1.json'
import { Game } from '../src/core/economy/game'
import { deserialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc, type ElementId } from '../src/core/sigil/types'
import type { PaintBand } from '../src/core/paint/types'

const color = (e: ElementId, strength = 1): PaintBand[] => [{ from: 0, to: 1, color: e, strength }]
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
function denseTriangles(): SigilDoc {
  let doc = emptyDoc()
  for (let i = 0; i < 24; i++) doc = addShape(doc, 'tri', {
    cx: 0, cy: 0, R: .4 + Math.floor(i / 6) * .08, rot: i * Math.PI / 18,
  }).doc
  return addShape(doc, 'circle', { cx: 0, cy: 0, r: .95 }).doc
}
const game = () => new Game(deserialize(JSON.stringify(graduation.state)))
function unlock(g: Game, full = false) {
  for (const r of R.resources.all()) g.state.res[r.id] = new Decimal('1e100000')
  expect(g.lightStar('s.paintDust.entry')).toBe(true)
  for (const e of ['earth', 'water', 'wind']) expect(g.lightStar('s.paintDust.' + e)).toBe(true)
  if (full) {
    g.state.research.push('r.dimension.compound')
    for (const r of R.research.all().filter(r => r.id.startsWith('r.coating.'))) {
      if (!g.state.research.includes(r.id)) g.state.research.push(r.id)
      if (r.levels) g.state.researchLv[r.id] = r.levels
      for (const id of r.unlocks.rules ?? []) g.state.rules[id] = 'mastered'
    }
  }
  g.invalidate()
}
const clear = (doc: SigilDoc): SigilDoc => ({ ...doc, paint: undefined, shapes: doc.shapes.map(s => ({ ...s, paint: undefined })) })
describe('planar coloring in the authoritative economic pass', () => {
  it('gives every legal core refinement level a real source-output gain below the shared cap', () => {
    const g = game(); unlock(g, true)
    const doc = triangle(); doc.shapes[0].paint = color('fire')
    const unpainted = g.economicForDoc(clear(doc))!.output.fire
    for (let level = 0; level <= 12; level++) {
      g.state.researchLv['r.coating.refine.core'] = level; g.invalidate()
      expect(g.economicForDoc(doc)!.output.fire.div(unpainted).toNumber()).toBeCloseTo(1.15 + .075 * level)
    }
  })
  it('has no effect before purchase, boosts the matched source after purchase, and leaves P untouched', () => {
    const g = game(), doc = triangle(); doc.shapes[0].paint = color('fire')
    const base = g.economicForDoc(clear(doc))!.output.fire, P = g.analyzeDoc(doc).geometricFour
    expect(g.economicForDoc(doc)!.output.fire.eq(base)).toBe(true)
    unlock(g)
    expect(g.economicForDoc(doc)!.output.fire.div(base).toNumber()).toBeCloseTo(1.15)
    expect(g.analyzeDoc(doc).geometricFour).toBe(P)
    expect(g.economicForDoc(doc)!.geometricFour.eq(g.economicForDoc(clear(doc))!.geometricFour)).toBe(true)
    const wrong = { ...doc, shapes: doc.shapes.map(s => ({ ...s, paint: color('water') })) }
    expect(g.economicForDoc(wrong)!.output.fire.eq(base)).toBe(true)
    expect(g.economicForDoc(wrong)!.output.steam.eq(0)).toBe(true)
  })
  it('scores partial coverage quadratically without charging unrelated decoration', () => {
    const g = game(); unlock(g)
    const doc = triangle(); doc.shapes[0].paint = color('fire', .5)
    const base = g.economicForDoc(clear(doc))!.output.fire
    expect(g.economicForDoc(doc)!.output.fire.div(base).toNumber()).toBeCloseTo(1 + .15 * .25)
    const large = addShape(doc, 'segment', { x1: -10, y1: -2, x2: 10, y2: -2 }, { guide: true }).doc
    large.shapes[1].paint = color('fire')
    const result = g.economicForDoc(large)!
    expect(result.paint!.dilution).toBe(1)
    expect(result.paint!.used).toBeCloseTo(4)
    expect(result.output.fire.gte(base)).toBe(true)
    expect(result.output.fire.div(base).toNumber()).toBeCloseTo(1 + .15 * (.5 * result.paint!.dilution) ** 2)
  })
  it('applies compound color to an existing binary confluence and retains real provenance', () => {
    const g = game(); unlock(g, true); g.state.rules['dv.confluence'] = 'mastered'; g.invalidate()
    let doc = emptyDoc()
    for (const [prim, x] of [['tri', -.36], ['hex', .36]] as const) doc = addShape(doc, prim, { cx: x, cy: 0, R: .12, rot: 0 }).doc
    for (const x of [-.2, .2]) doc = addShape(doc, 'circle', { cx: x, cy: 0, r: .4 }).doc
    const base = g.economicForDoc(doc)!.output.steam
    expect(base.gt(0)).toBe(true)
    const painted = { ...doc, shapes: doc.shapes.map(s => s.prim === 'circle' ? { ...s, paint: color('steam') } : s) }
    const result = g.economicForDoc(painted)!
    expect(result.output.steam.div(base).toNumber()).toBeCloseTo(1.5)
    expect(result.paint!.lines.some(l => l.law === 'domain' && l.score === 1)).toBe(true)
  })
  it('shares one root quota between nested designs and takes reference accord once per path', () => {
    const g = game(); unlock(g, true)
    const leaf = triangle(); leaf.shapes[0].paint = color('fire'); leaf.paint = { version: 1, bands: color('fire') }
    const leafId = g.createDesign('Leaf', leaf)
    let child = addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .6, rot: 0, did: Number(leafId.slice(1)) }).doc
    child.shapes[0].paint = color('fire'); child.paint = { version: 1, bands: color('fire') }
    const childId = g.createDesign('Child', child)
    const root = addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .6, rot: 0, did: Number(childId.slice(1)) }).doc
    root.shapes[0].paint = color('fire')
    const withAccord = g.economicForDoc(root)!, original = [...g.state.research]
    g.state.research = g.state.research.filter(id => id !== 'r.coating.law.reference'); g.invalidate()
    const without = g.economicForDoc(root)!
    const gain = withAccord.output.fire.div(without.output.fire).toNumber()
    expect(gain).toBeGreaterThan(1); expect(gain).toBeLessThanOrEqual(1.5 + 1e-9)
    g.state.research = original; g.invalidate()
    expect(g.economicForDoc(root)!.paint!.budget).toBe(48)
    expect(g.economicForDoc(root)!.paint!.used).toBeGreaterThan(without.paint!.used - 1e-8)
  })
  it('keeps dense unpainted works productive after coloring is unlocked', () => {
    const g = game(), doc = denseTriangles()
    expect(g.analyzeDoc(doc).cores.length).toBeGreaterThan(230)
    const base = g.economicForDoc(doc)!
    expect(base.total.gt(0)).toBe(true)
    unlock(g, true)
    const result = g.economicForDoc(doc)!
    expect(result.paint!.used).toBe(0)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(base.total).toNumber()).toBeCloseTo(1)
  })
  it('does not spend symmetry work on the cores of a single painted circle', () => {
    const g = game(), doc = denseTriangles(); unlock(g, true)
    const base = g.economicForDoc(doc)!
    const painted = { ...doc, shapes: doc.shapes.map(s => s.prim === 'circle' ? { ...s, paint: color('fire') } : s) }
    const result = g.economicForDoc(painted)!
    expect(result.paint!.complete).toBe(true)
    expect(result.paint!.used).toBe(0)
    expect(result.paint!.lines.some(l => l.law === 'symmetry' && l.gain > 0)).toBe(false)
    expect(result.total.div(base.total).toNumber()).toBeCloseTo(1)
  })
  it('requires colored actual cores and rewards matching complete units at distinct centers', () => {
    const g = game(); unlock(g, true)
    let doc = emptyDoc()
    for (const x of [-.35, .35]) {
      doc = addShape(doc, 'tri', { cx: x, cy: 0, R: .1, rot: x<0?0:Math.PI }).doc
      doc = addShape(doc, 'circle', { cx: x, cy: 0, r: .2 }).doc
    }
    const base = g.economicForDoc(doc)!
    const emptyCores = { ...doc, shapes: doc.shapes.map(s => s.prim === 'circle' ? { ...s, paint: color('fire') } : s) }
    expect(g.economicForDoc(emptyCores)!.paint!.lines.some(l=>l.law==='symmetry'&&l.gain>0)).toBe(false)
    const painted = { ...doc, shapes: doc.shapes.map(s => ({ ...s, paint: color('fire') })) }
    const result = g.economicForDoc(painted)!
    expect(result.paint!.complete).toBe(true)
    const symmetry=result.paint!.lines.filter(l=>l.law==='symmetry')
    expect(symmetry).toHaveLength(2)
    for(const line of symmetry)expect(line.score).toBeCloseTo(.5,9)
    expect(result.total.div(base.total).toNumber()).toBeCloseTo(3.025)
  })
  it('continues withholding incomplete physical coating instead of awarding partial production', () => {
    const g = game(); unlock(g, true)
    let doc = triangle()
    for (let i = 0; i < 500; i++) {
      doc = addShape(doc, 'segment', { x1: -.8, y1: -.8, x2: .8, y2: -.8 }, { guide: true }).doc
      doc.shapes.at(-1)!.paint = [{ from: i / 2000, to: .6 + i / 2000, color: 'fire', strength: 1 }]
    }
    const result = g.economicForDoc(doc)!
    expect(result.paint!.complete).toBe(false)
    expect(result.total.eq(0)).toBe(true)
  })
  it('rejects dense non-corresponding circle groups before expanding cross-source pairs', () => {
    const g = game(); unlock(g, true)
    let doc = denseTriangles()
    for (const [cx, cy] of [[-.04, 0], [.04, 0], [0, .04]]) {
      doc = addShape(doc, 'circle', { cx, cy, r: .9 }).doc
      doc.shapes.at(-1)!.paint = (['fire', 'earth', 'water', 'wind', 'aether'] as const).map((e, i) => ({
        from: i / 5, to: (i + 1) / 5, color: e, strength: 1,
      }))
    }
    const result = g.economicForDoc(doc)!
    expect(result.paint!.used).toBe(0)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.gt(0)).toBe(true)
    expect(result.total.eq(g.economicForDoc(clear(doc))!.total)).toBe(true)
  })
})
