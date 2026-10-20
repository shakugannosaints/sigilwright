import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { discoverableResearch, researchDiscoveryRuleIds } from '../src/core/economy/research-discovery'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { subInfoFromAnalysis } from '../src/core/sigil/sub-contract'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'
import { deserialize, serialize } from '../src/core/save/save'
import { PHI } from '../src/content/primitives/curves'
import { postElementDoc } from '../src/content/testing/postElementPresets'
import { processingExamples } from './fixtures/processingExamples'
import { exampleDrawing,exampleForRule,referenceExamples } from '../src/ui/codex/referenceExamples'
import Decimal from 'break_eternity.js'
import { paintLawStar } from '../src/core/paint/stars'
import { paintLawResearch } from '../src/core/paint/progression'

const put = (doc: SigilDoc, prim: string, p: Record<string, number>) => addShape(doc, prim, p).doc
const polygon = (prim: string, R = .4) => put(emptyDoc(), prim, { cx: 0, cy: 0, R, rot: Math.PI / 2 })
const baseline = defaultContext({ wardTier: 1, precision: .01, capacity: 400,
  ruleState: id => id === 'core.tri' ? 'mastered' : 'unknown' })
const child = subInfoFromAnalysis(analyze(polygon('tri'), baseline))

function width() {
  let doc = polygon('tri', .45)
  const vertices = R.primitives.must('tri').geom(doc.shapes[0].p).vertices
  const sag = .45 * Math.sqrt(3) * (1 - Math.cos(Math.PI / 6))
  for (let i = 0; i < 3; i++) {
    const v = vertices[i], a = vertices[(i + 1) % 3], b = vertices[(i + 2) % 3]
    const dx = b.x - a.x, dy = b.y - a.y
    const mx = (a.x + b.x) / 2 - v.x, my = (a.y + b.y) / 2 - v.y
    doc = put(doc, 'arc', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, h: -dy * mx + dx * my > 0 ? sag : -sag })
  }
  return doc
}
function growth() {
  let doc = put(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: .8, rot: 0, q: 8, w: 1 })
  for (let j = 0; j < 5; j++) {
    const angle = 4 * Math.PI - j * Math.PI / 2, radius = .8 * PHI ** -j
    doc = put(doc, 'tri', { cx: radius * Math.cos(angle), cy: radius * Math.sin(angle), R: .1 * PHI ** -j, rot: Math.PI / 2 })
  }
  return doc
}
function spokes() {
  let doc = emptyDoc()
  for (let i = 0; i < 3; i++) doc = put(doc, 'segment', { x1: 0, y1: 0,
    x2: .6 * Math.cos(i * 2 * Math.PI / 3), y2: .6 * Math.sin(i * 2 * Math.PI / 3) })
  return doc
}
function amplifierWheel(d = .55, r = .275, ports = false, doc = emptyDoc(), phase = 0) {
  for (let i = 0; i < 6; i++) {
    const a = phase + i * Math.PI / 3
    doc = put(doc, 'circle', { cx: d * Math.cos(a), cy: d * Math.sin(a), r })
    if (ports) doc = put(doc, 'ray', { x: (d + r) * Math.cos(a), y: (d + r) * Math.sin(a), a })
  }
  return doc
}
const samples: Record<string, () => SigilDoc> = {
  'amp.wheel': () => amplifierWheel(),
  'amp.petals': () => amplifierWheel(.5, .35),
  'amp.tangent': () => amplifierWheel(),
  'amp.align': () => amplifierWheel(.66, .231, false, amplifierWheel(.28, .098), Math.PI / 6),
  'amp.outlets': () => amplifierWheel(.55, .275, true),
  'dv.triconfluence':()=>postElementDoc('fireEarthWater'),
  'core.square': () => polygon('square'),
  'core.hex': () => polygon('hex'),
  'core.spokes': spokes,
  'core.pent': () => polygon('pent'),
  'core.sub': () => put(emptyDoc(), 'sub', { did: 7, cx: 0, cy: 0, r: .5, rot: 0 }),
  'core.itri': () => put(emptyDoc(), 'itri', { ax: 0, ay: -.6, rot: Math.PI / 2, h: 1.1, w: .4 }),
  'st.stream': () => put(polygon('tri', .2), 'circle', { cx: 0, cy: 0, r: .5 }),
  'st.width': width,
  'st.petal': () => put(put(emptyDoc(), 'rose', { cx: 0, cy: 0, R: .9, rot: 0, n: 4 }), 'tri', { cx: .5, cy: 0, R: .06, rot: Math.PI / 2 }),
  'st.lock': () => put(polygon('tri', .6), 'cycloid', { cx: 0, cy: 0, R: .6, rot: Math.PI / 2, n: 3 }),
  'st.growth': growth,
  'st.region.enclosure': () => processingExamples().winding,
  'st.region.annulus': () => processingExamples().winding,
  'st.region.shared': () => processingExamples().mixer,
  'st.region.tangent': () => processingExamples().closed,
  'st.region.rotation': () => processingExamples().parallel,
  'st.region.opposition': () => processingExamples().parallel,
}

describe('complete current one-off geometric research discovery coverage', () => {
  const research = R.research.all().filter(r => !r.campaign&&!r.id.startsWith('r.coating.')&&discoverableResearch(r.id))
  const pairs = research.flatMap(r => researchDiscoveryRuleIds(r.id).map(rule => [r.id, rule] as const))
  it('covers every current eligible rule rather than only the early polygon cases', () => {
    expect([...new Set(pairs.map(([, rule]) => rule))].sort()).toEqual(Object.keys(samples).filter(id=>R.rules.has(id)).sort())
  })
  it.each(pairs)('recognizes %s through %s with no premature effect or repeated discovery', (id, rule) => {
    const g = new Game(), doc = samples[rule]()
    if(rule==='dv.triconfluence'){
      g.state.ward=6;g.state.flags.ending=1
      g.state.research.push('r.elements.fireWind','r.elements.earthWater');g.invalidate()
    }
    // This unit test isolates registered recognition; native ink access is tested separately below.
    const context = { ...baseline, ink: rule.startsWith('st.region.')
      ? { coverage: .1, power: 1, similar: true, opposite: true, geometry: true } : undefined,
      researchPending: (research: string) => !g.hasResearched(research), sub: (did: number) => did === 7 ? child : null }
    if(rule==='dv.triconfluence')context.tune=(id,f)=>id==='elements.fireWind'||id==='elements.earthWater'?1:f
    const before = g.researchCost(id), result = analyze(doc, context)
    expect(result.observations?.some(hit => hit.rule === rule)).toBe(true)
    expect(result.features.applied.has(rule)).toBe(false)
    expect(result.lines.some(line => line.rule === rule && line.active)).toBe(false)
    const preview = unpackPreview(structuredClone(packPreview(1, result)))
    g.notice(preview); g.notice(preview)
    expect(g.state.researchDiscoveries.filter(item => item === id)).toHaveLength(1)
    expect(g.hasResearch(id)).toBe(false)
    expect(g.researchDiscount(id)).toBe(.5)
    for (const [currency, amount] of Object.entries(before)) expect(g.researchCost(id)[currency].eq(amount.mul(.5))).toBe(true)
    expect(new Game(deserialize(serialize(g.state))).researchDiscount(id)).toBe(.5)
    const guides = { ...doc, shapes: doc.shapes.map(s => ({ ...s, guide: true })) }
    expect(analyze(guides, context).observations?.some(hit => hit.rule === rule)).toBe(false)
  })

  it('uses a real saved generator for sub-sigil discovery and rejects missing references', () => {
    const g = new Game(), id = g.createDesign('child', polygon('tri'))
    const doc = put(emptyDoc(), 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .5, rot: 0 })
    const result = g.analyzeDoc(doc)
    expect(result.observations?.some(hit => hit.rule === 'core.sub')).toBe(true)
    expect(result.total).toBe(0)
    g.notice(result)
    expect(g.researchDiscount('r.sub')).toBe(.5)
    expect(g.hasResearch('r.sub')).toBe(false)
    const missing = put(emptyDoc(), 'sub', { did: 999, cx: 0, cy: 0, r: .5, rot: 0 })
    expect(g.analyzeDoc(missing).observations?.some(hit => hit.rule === 'core.sub')).toBe(false)
  })

  it('keeps the current native processing gate distinct from isolated region recognition', () => {
    const g = new Game()
    g.state.flags['ink.0'] = 1
    g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
      usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
    g.invalidate()
    expect(g.ctx().ink).toBeUndefined()
    const a = g.analyzeDoc(processingExamples().winding)
    expect(a.observations?.some(hit => hit.rule.startsWith('st.region.'))).toBe(false)
    g.notice(a)
    expect(g.researchDiscovered('r.ink.processing')).toBe(false)
  })

  it.each(['st.stream', 'st.width', 'st.petal', 'st.lock', 'st.growth'])('does not treat a bare curve as evidence for %s', rule => {
    const doc = samples[rule]()
    const bare = { ...doc, shapes: doc.shapes.filter(s => s.prim !== 'tri') }
    expect(analyze(bare, baseline).observations?.some(hit => hit.rule === rule)).toBe(false)
  })
})

describe('coloring observations remain separate from star purchases',()=>{
  it.each(['coreRegion','fusionRegion','boundary','symmetry','reference','ampCapacity','ampFollow'] as const)('%s observations keep ownership and star prices unchanged',law=>{
    const g=new Game(),id=paintLawResearch(law),rule='paint.'+law,star=paintLawStar(law)!
    g.state.ward=6;g.state.flags.ending=1
    g.state.research=R.research.all().filter(r=>(!r.retired&&!r.disabled||r.id.startsWith('r.coating.'))&&r.id!==id).map(r=>r.id)
    g.state.researchLv['r.coating.capacity']=5
    for(const r of R.rules.all())if(r.id!==rule)g.state.rules[r.id]='mastered'
    for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e500')
    g.invalidate()
    const drawing=exampleDrawing(law==='symmetry'?referenceExamples().find(e=>e.id==='paint-ring')!:exampleForRule(rule)!),price=g.starCost(star)
    let doc=drawing.doc
    if(drawing.dependency){const child=g.createDesign('Example source',drawing.dependency);doc={...doc,shapes:doc.shapes.map(s=>s.prim==='sub'?{...s,p:{...s.p,did:Number(child.slice(1))}}:s)}}
    const economy=g.economicForDoc(doc)!
    if(law==='symmetry'){
      // Expensive correspondence is evaluated only after purchase.
      expect(g.ctx().paint!.laws).not.toContain(law)
      g.noticePaint(economy.paint)
      expect(g.state.rules[rule]).toBe('unknown');expect(g.hasResearch(id)).toBe(false)
      expect(g.starCost(star).eq(price)).toBe(true);return
    }
    expect(economy.paint!.lines.some(l=>l.law===law&&l.score>.8&&!l.active),JSON.stringify(economy.paint!.lines.filter(l=>l.law===law))).toBe(true)
    g.noticePaint(economy.paint);g.noticePaint(economy.paint)
    expect(g.state.rules[rule]).toBe('aware');expect(g.hasResearch(id)).toBe(false)
    expect(g.researchDiscovered(id)).toBe(false);expect(g.starCost(star).eq(price)).toBe(true)
    expect(g.economicForDoc(doc)!.total.eq(economy.total)).toBe(true)
  })
})
