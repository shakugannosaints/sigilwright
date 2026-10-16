import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { settleEconomy } from '../src/core/sigil/economy'
import { coreGeometryKey } from '../src/core/geometry/facts'
import { importDesignPackage } from '../src/core/save/designPackage'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, fusionOf, type Features, type RuleHit, type SigilDoc } from '../src/core/sigil/types'
import { findLenses } from '../src/content/rules/chapter2'

const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .00001, symCap: 30, junctionCap: 1000,
  ruleState: id => id === 'core.interstice' ? 'unknown' : 'mastered' })
const derive = (f: Features, values: Map<string, number>, context = ctx) => R.rules.must('dv.confluence').derive!(f, context, values)
const add = (d: SigilDoc, prim: string, cx: number, cy: number, r: number) => addShape(d, prim,
  prim === 'circle' ? { cx, cy, r } : { cx, cy, R: r, rot: Math.PI / 2 }).doc
const legal = (hits: RuleHit[]) => {
  expect(new Set(hits.flatMap(h => h.sourceIds!)).size).toBe(hits.length * 2)
  expect(new Set(hits.map(h => [...h.domainIds!].sort().join('|'))).size).toBe(hits.length)
}
const playerDoc = importDesignPackage(readFileSync(new URL('./fixtures/confluence-player-code.txt', import.meta.url), 'utf8')).designs[0].doc
const playerContext = { ...ctx, ruleState: () => 'mastered' as const, tune: (id: string, fallback: number) => id === 'dv.confluence.coef' ? 1.3 : fallback }
let cachedPlayer: ReturnType<typeof analyze> | undefined
const player = () => cachedPlayer ??= analyze(playerDoc, playerContext)
const rates = (a: ReturnType<typeof analyze>) => new Map(a.cores.map(c => [c.core.id, c.value * (a.factors?.global ?? 1) * a.eta]))

it('completes all eight directions in the original player design, even when seven would pay slightly more', () => {
  const a = player(), economic = settleEconomy(a, playerContext).economy
  expect(a.shapesActive).toBe(76)
  expect(findLenses(a.features)).toHaveLength(8)
  expect(a.lines.find(l => l.rule === 'dv.confluence')?.count).toBe(8)
  const hits = derive(a.features, rates(a), playerContext)
  expect(hits).toHaveLength(8); legal(hits)
  expect(new Set(hits.flatMap(h => h.sourceIds!)).size).toBe(16)
  expect(economic.planarConfluences).toHaveLength(8)
  expect(economic.planarConfluences!.reduce((n, h) => n + Number(h.value), 0)).toBeCloseTo(.0003351851358868839, 16)
  expect(economic.output.fire.gt(0)).toBe(true)
  expect(economic.output.water.gt(0)).toBe(true)
})

it('keeps player allocations stable when source and circle lists, IDs and vertex order change', () => {
  const f = player().features, values = rates(player())
  const signature = (features: Features, hits: RuleHit[]) => {
    const cores = new Map(features.cores.map(c => [c.id, coreGeometryKey(c)]))
    const circles = new Map(features.circles.map(c => [c.id, JSON.stringify([c.c.x, c.c.y, c.r])]))
    return hits.map(h => JSON.stringify([h.sourceIds!.map(id => cores.get(id)).sort(), h.domainIds!.map(id => circles.get(id)).sort(), h.produce])).sort()
  }
  const reversed = { ...f, cores: [...f.cores].reverse(), circles: [...f.circles].reverse() }
  const cores = reversed.cores.map((c, i) => ({ ...c, id: `rename:${i}`, vertices: [...c.vertices].reverse() }))
  const renamed = { ...reversed, cores }
  const renamedValues = new Map(cores.map((c, i) => [c.id, values.get(reversed.cores[i].id)!]))
  const expected = signature(f, derive(f, values, playerContext))
  expect(signature(reversed, derive(reversed, values, playerContext))).toEqual(expected)
  expect(signature(renamed, derive(renamed, renamedValues, playerContext))).toEqual(expected)
})

function branch(alternativeShared: boolean) {
  let d = add(add(add(emptyDoc(), 'circle', -.2, 0, .4), 'circle', .2, 0, .4), 'circle', -.2, .4, .4)
  d = add(d, 'tri', -.35, -.15, .03)
  d = add(d, 'tri', alternativeShared ? -.4 : .05, alternativeShared ? -.06 : -.1, .03)
  d = add(d, 'hex', .35, 0, .03)
  d = add(d, 'square', -.2, .6, .03)
  return { d, f: analyze(d, ctx).features, ids: d.shapes.slice(3).map(s => `core:${s.id}`) }
}

it('reassigns a stronger shared core instead of leaving a valid second lens empty', () => {
  const { f, ids } = branch(false), amounts = [9, .0001, 1, 16]
  const hits = derive(f, new Map(ids.map((id, i) => [id, amounts[i]])))
  expect(hits).toHaveLength(2); legal(hits)
  expect(hits.map(h => h.produce)).toEqual([{ steam: 1.5 }, { magma: .02 }])
  const painted = derive(f, new Map(ids.map((id, i) => [id, amounts[i]])), { ...ctx,
    paintFusionGain: (_sources, _domains, e) => e === 'magma' ? 100 : 1 })
  expect(painted).toHaveLength(2); legal(painted)
  expect(painted.reduce((n, h) => n + h.value!, 0)).toBeCloseTo(3.5)
})

it('compares whole allocations after count, including source-specific paint gains', () => {
  const { d, f, ids } = branch(true), amounts = [9, 4, 1, 16]
  const hits = derive(f, new Map(ids.map((id, i) => [id, amounts[i]])), { ...ctx,
    paintFusionGain: (sources, domains) => domains.includes(d.shapes[1].id)
      ? sources.includes(ids[0]) ? 5 : 6 : sources.includes(ids[0]) ? 1 : .1 })
  expect(hits).toHaveLength(2); legal(hits)
  expect(hits.reduce((n, h) => n + h.value!, 0)).toBe(12)
})

it('keeps independent source components independent of each other\'s income', () => {
  const { f, ids } = branch(false), amounts = [9, .0001, 1, 16]
  const values = new Map(ids.map((id, i) => [id, amounts[i]]))
  const shift = (p: { x: number; y: number }) => ({ x: p.x + 5, y: p.y })
  const copies = f.cores.map(c => ({ ...c, id: `copy:${c.id}`, center: shift(c.center), vertices: c.vertices.map(shift),
    edges: c.edges.map(([a, b]) => [shift(a), shift(b)] as [typeof a, typeof b]) }))
  const combined = { ...f, cores: [...f.cores, ...copies], circles: [...f.circles, ...f.circles.map(c => ({ ...c, id: `copy:${c.id}`, c: shift(c.c) }))] }
  const hits = derive(combined, new Map([...values, ...[...values].map(([id, v]) => [`copy:${id}`, v * 1e15] as [string, number])]))
  expect(hits).toHaveLength(4); legal(hits)
  expect(hits.filter(h => h.sourceIds!.every(id => !id.startsWith('copy:'))).map(h => h.produce)).toEqual(derive(f, values).map(h => h.produce))
})

it('preserves the dimension-dependent fusion recipes', () => {
  const { f, ids } = branch(false)
  const single = { ...f, cores: f.cores.filter(c => c.id === ids[0] || c.id === ids[2]).map(c => ({ ...c, element: c.id === ids[2] ? 'wind' as const : c.element })) }
  const values = new Map(single.cores.map(c => [c.id, 4]))
  expect(derive(single, values)).toHaveLength(0)
  const hits = derive(single, values, { ...ctx, dimension: { level: 3, capacity: 1000, depth: 3 } })
  expect(hits).toHaveLength(1); legal(hits)
  expect(hits[0].produce).toEqual({ fireWind: 2 })
})

function ring(n: number) {
  let d = emptyDoc()
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 16 + i * Math.PI * 2 / n, x = Math.cos(a), y = Math.sin(a)
    d = add(d, 'circle', .5 * x, .5 * y, Math.sin(Math.PI / n))
    d = add(d, 'tri', .58 * x, .58 * y, .012)
    d = add(d, 'hex', .58 * x, .58 * y, .012)
  }
  return analyze(d, ctx)
}

it('fills eight- and twelve-direction rings without reusing a core or a lens', () => {
  for (const n of [8, 12]) {
    const a = ring(n), hits = derive(a.features, rates(a))
    expect(findLenses(a.features)).toHaveLength(n)
    expect(hits).toHaveLength(n); legal(hits)
    expect(settleEconomy(a, ctx).economy.planarConfluences).toHaveLength(n)
  }
})

// Independent exhaustive assignment oracle over real geometry, not a second
// implementation of the production branch ordering, memo or pruning.
function oracle(f: Features, values: Map<string, number>) {
  const inside = (c: Features['circles'][number], p: { x: number; y: number }) => Math.hypot(c.c.x - p.x, c.c.y - p.y) <= c.r + f.tol
  const side = (a: Features['circles'][number], b: Features['circles'][number]) => f.cores.filter(c => c.vertices.every(p => inside(a, p)) && !inside(b, c.center))
  const groups = findLenses(f).map(([a, b]) => side(a, b).flatMap(x => side(b, a).flatMap(y => {
    const value = .5 * Math.sqrt(values.get(x.id)! * values.get(y.id)!)
    return fusionOf(x.element, y.element) && value > 0 ? [{ ids: [x.id, y.id], value }] : []
  })))
  let best = { count: 0, value: 0 }
  const used = new Set<string>()
  const visit = (i: number, count: number, value: number) => {
    if (i === groups.length) {
      if (count > best.count || count === best.count && value > best.value) best = { count, value }
      return
    }
    visit(i + 1, count, value)
    for (const p of groups[i]) if (p.ids.every(id => !used.has(id))) {
      p.ids.forEach(id => used.add(id)); visit(i + 1, count + 1, value + p.value); p.ids.forEach(id => used.delete(id))
    }
  }
  visit(0, 0, 0); return best
}

it('matches count-first exhaustive assignments under unequal source values and missing sources', () => {
  const a = ring(6), f = a.features
  for (let seed = 0; seed < 24; seed++) {
    const values = new Map(f.cores.map((c, i) => [c.id, (i * 13 + seed * 7) % 11]))
    const expected = oracle(f, values), hits = derive(f, values)
    expect(hits).toHaveLength(expected.count); legal(hits)
    expect(hits.reduce((n, h) => n + h.value!, 0)).toBeCloseTo(expected.value, 12)
  }
})

it('preserves legal production when a dense component exceeds the candidate cache', () => {
  const f = player().features, originalValues = rates(player())
  const cores = f.cores.flatMap(c => Array.from({ length: 24 }, (_, i) => ({ ...c, id: `${c.id}:copy${i}` })))
  const values = new Map(cores.map(c => [c.id, originalValues.get(c.id.replace(/:copy\d+$/, ''))!]))
  const hits = derive({ ...f, cores }, values, playerContext)
  expect(hits).toHaveLength(8); legal(hits)
  expect(hits.every(h => h.value! > 0)).toBe(true)
})

it('preserves the best available pair beyond the recursive component limit', () => {
  let d = add(add(emptyDoc(), 'circle', -.2, 0, .4), 'circle', .2, 0, .4)
  d = add(add(d, 'tri', -.35, -.15, .03), 'hex', .35, 0, .03)
  const a = analyze(d, ctx), first = a.features.circles.find(c => c.id === d.shapes[0].id)!
  const circles = Array.from({ length: 65 }, (_, i) => {
    const angle = (i - 32) * .005
    return { id: `extra:${i}`, c: { x: -.2 + .4 * Math.cos(angle), y: .4 * Math.sin(angle) }, r: .4 }
  })
  const f = { ...a.features, circles: [first, ...circles] }, hits = derive(f, rates(a))
  expect(findLenses(f)).toHaveLength(65)
  expect(hits).toHaveLength(1); legal(hits)
  expect(hits[0].value).toBeGreaterThan(0)
})
