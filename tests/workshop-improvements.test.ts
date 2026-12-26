import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { tryEvaluate } from '../src/core/math/expr'
import { runCommand, suggest } from '../src/core/commands/parse'
import { addShape, applyConstruct, clearGuides, setGuide } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { curvesPath } from '../src/ui/sigil/render'
import { visibleNamed } from '../src/core/sigil/named-visibility'
import { topoOrder, solveBlueprint } from '../src/core/graph/solve'
import { zeroFlow, type BPNode, type Blueprint } from '../src/core/graph/types'
import { calculationText } from '../src/ui/kit/calculations'
import { BAL } from '../src/content/economy/balance'
import { serialize, deserialize } from '../src/core/save/save'

describe('workshop precision and construction lines', () => {
  it('clears only guides, detaches real descendants and preserves precise coordinates', () => {
    const source = addShape(emptyDoc(), 'tri', { cx: 1 / 3, cy: 0, R: .4, rot: 0 }, { guide: true })
    const derived = applyConstruct(source.doc, source.id, 'incircle')
    const doc = setGuide(derived.doc, derived.ids, false)
    const next = clearGuides(doc)
    expect(next.shapes.map(s => s.id)).toEqual(derived.ids)
    expect(next.shapes[0].bind).toBeUndefined()
    expect(next.shapes[0].p).toEqual(doc.shapes[1].p)
    expect(doc.shapes).toHaveLength(2)
    expect(doc.shapes[1].bind).toBeDefined()
    expect(clearGuides(next)).toBe(next)
  })
  it('retains equal thirds at both axes below 1e-9 drawing error', () => {
    const path = curvesPath([0, 1, 2].flatMap(i => [
      { t: 'seg' as const, a: { x: i / 3, y: 0 }, b: { x: (i + 1) / 3, y: 0 } },
      { t: 'seg' as const, a: { x: 0, y: i / 3 }, b: { x: 0, y: (i + 1) / 3 } },
    ]))
    expect(path).toContain('0.3333333333')
    expect(path).toContain('0.6666666667')
    expect(path).not.toContain('NaN')
    const lengths = [...path.matchAll(/M([\d.-]+)[ ,]([\d.-]+)L([\d.-]+)[ ,]([\d.-]+)/g)].map(m => Math.hypot(Number(m[3]) - Number(m[1]), Number(m[4]) - Number(m[2])))
    expect(lengths).toHaveLength(6)
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(1e-9)
  })
})

describe('numeric console primitives', () => {
  const env = () => ({ doc: emptyDoc(), selection: [], unlocked: () => true, num: tryEvaluate, canEmbed: (did: number) => did === 2 })
  it.each(['pent r=1/3 rot=30', 'itri x=1/3 h=0.5 w=0.2', 'arc x1=-0.5 x2=0.5 h=1/3', 'rose n=6', 'cycloid n=3', 'spiral q=8 w=-1', 'sub did=2'])('draws finite geometry: %s', source => {
    const result = runCommand(source, env())
    expect(result.ok).toBe(true)
    const shape = result.doc!.shapes[0]
    expect(Object.values(shape.p).every(Number.isFinite)).toBe(true)
    expect(curvesPath(R.primitives.must(shape.prim).geom(shape.p).curves)).not.toMatch(/NaN|Infinity/)
    expect(suggest(source.split(' ')[0])).not.toHaveLength(0)
  })
  it('enforces unlocks, variants and saved references', () => {
    expect(runCommand('pent', { ...env(), unlocked: () => false }).ok).toBe(false)
    expect(runCommand('rose n=999', env()).ok).toBe(false)
    expect(runCommand('itri h=-1', env()).ok).toBe(false)
    expect(runCommand('sub did=1', env()).ok).toBe(false)
  })
  it('retains fractions and can clear guide strokes', () => {
    const result = runCommand('pent r=1/3 guide=1', env())
    expect(result.doc!.shapes[0].p.R).toBe(1 / 3)
    expect(result.doc!.shapes[0].guide).toBe(true)
    expect(runCommand('clear-guides', { ...env(), doc: result.doc! }).doc!.shapes).toHaveLength(0)
  })
  it('has an entry for every primitive', () => {
    for (const prim of R.primitives.all()) expect(R.commands.all().some(c => c.verbs.includes(prim.verb))).toBe(true)
  })
})

describe('routing and catalogue progress', () => {
  const node = (id: string, type: string, cfg = {}): BPNode => ({ id, type, x: 0, y: 0, cfg })
  it('merges and redistributes every element without altering flow scales', () => {
    const g = new Game()
    g.state.research.push('r.splitter', 'r.merger', 'r.routing'); g.invalidate()
    const merge = node('m', 'merger'), split = node('s', 'splitter', { n: 6 })
    const env = g.nodeEnv(merge)
    const a = { ...zeroFlow(), fire: 12, aether: new Decimal('1e300') }
    const b = { ...zeroFlow(), water: 18, aether: new Decimal('2e300') }
    const merged = R.nodes.must('merger').solve(merge, { i1: a, i6: b }, env).out.out
    expect(merged.fire).toBe(12); expect(merged.water).toBe(18)
    expect(new Decimal(merged.aether).eq('3e300')).toBe(true)
    const divided = R.nodes.must('splitter').solve(split, { in: merged }, env).out
    expect(Object.keys(divided)).toHaveLength(6)
    expect(new Decimal(divided.o1.aether).mul(6).eq(merged.aether)).toBe(true)
    expect(divided.o1.fire).toBe(2)
    expect(R.nodes.must('merger').usesSlot).toBe(false)
  })
  it('limits ports until extension is researched and survives saves', () => {
    const g = new Game(), n = node('m', 'splitter', { n: 99 })
    expect(R.nodes.must('splitter').ports(n, g.nodeEnv(n))).toHaveLength(4)
    g.state.research.push('r.routing'); g.invalidate()
    expect(R.nodes.must('splitter').ports(n, g.nodeEnv(n))).toHaveLength(7)
    g.state.blueprint.nodes.push({ ...n, cfg: { n: 6 } })
    const loaded = new Game(deserialize(serialize(g.state)))
    const restored = loaded.state.blueprint.nodes.find(x => x.id === n.id)!
    expect(restored.type).toBe('splitter')
    expect(R.nodes.must('splitter').ports(restored, loaded.nodeEnv(restored))).toHaveLength(7)
    n.cfg!.n = NaN
    expect(R.nodes.must('splitter').ports(n, g.nodeEnv(n))).toHaveLength(3)
  })
  it('uses native-tool collection gates independently of catalogue chapter grouping', () => {
    const g = new Game()
    expect(g.namedReady('named.golden')).toBe(false)
    expect(g.namedReady('named.seed')).toBe(true)
    expect(g.namedReady('named.flower')).toBe(true)
    expect(R.named.must('named.flower').progress?.primitives).toEqual(['circle'])
    g.state.ward = 3; g.state.research.push('r.pent', 'r.star'); g.invalidate()
    expect(g.namedReady('named.golden')).toBe(true)
    expect(g.namedReady('named.flower')).toBe(true)
    expect(visibleNamed({}).some(n => n.id === 'named.gauss')).toBe(false)
    expect(visibleNamed({ 'named.gauss': 1 }).some(n => n.id === 'named.gauss')).toBe(true)
  })
  it('preserves stable topological order, parallel edges and cycle exclusion', () => {
    const bp: Blueprint = { nodes: ['a', 'b', 'c', 'd', 'e'].map(id => node(id, 'merger')), links: [
      { id: 'ab', from: 'a', fromPort: 'out', to: 'b', toPort: 'i1' },
      { id: 'ab2', from: 'a', fromPort: 'out', to: 'b', toPort: 'i2' },
      { id: 'bc', from: 'b', fromPort: 'out', to: 'c', toPort: 'i1' },
      { id: 'de', from: 'd', fromPort: 'out', to: 'e', toPort: 'i1' },
      { id: 'ed', from: 'e', fromPort: 'out', to: 'd', toPort: 'i1' },
    ] }
    expect(topoOrder(bp).map(n => n.id)).toEqual(['a', 'b', 'c'])
    const g = new Game()
    expect([...solveBlueprint(bp, { type: id => R.nodes.get(id), env: n => g.nodeEnv(n), active: () => true }).nodes.keys()]).toEqual(['a', 'b', 'c'])
  })
  it('formula descriptions follow balance constants', () => {
    expect(calculationText('stardust')).toContain(String(BAL.v5.prestige.dustDiv))
    expect(calculationText('crown')).toContain(String(BAL.v5.prestige.crownDiv))
    expect(calculationText('crown')).toContain('^0.5')
    expect(calculationText('crown')).toContain('本次升阶周期已获得的星尘')
    expect(calculationText('seal')).toContain(String(BAL.v5.prestige.sealDiv))
    expect(calculationText('seal')).toContain('上次归一后已获得的冕晶')
    expect(calculationText('trial')).toContain('min(3, 1 +')
  })
})
