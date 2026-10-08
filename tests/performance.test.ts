import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { clusterPoints, intersect } from '../src/core/geometry/intersect'
import { dist, type V2 } from '../src/core/math/vec'
import { analyze } from '../src/core/sigil/analyze'
import { serialize } from '../src/core/save/save'
import { buildFeatures } from '../src/core/sigil/features'
import { defaultContext } from '../src/core/sigil/analyze'
import { cloneDoc, sameDoc, shareDoc, updateShape } from '../src/core/sigil/ops'
import { emptyDoc, type Curve, type ShapeDef, type SigilAnalysis, type SigilDoc, type SubInfo } from '../src/core/sigil/types'
import { buildNestedDrawing, type NestedUse } from '../src/ui/sigil/nested'
import { BitmapContents, BitmapPool, thumbBitmap } from '../src/ui/sigil/bitmap'
import { buildSnapIndex, snapMove, snapPoint } from '../src/ui/studio/snap'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'
import { TAU, angleNear, angleOf, modAngle, sub } from '../src/core/math/vec'

const shape = (seq: number, prim: string, p: Record<string, number>, guide = false): ShapeDef => ({ id: `s${seq}`, seq, prim, p, ...(guide ? { guide: true } : {}) })
const doc = (shapes: ShapeDef[]): SigilDoc => ({ shapes, nextSeq: shapes.length + 1 })
const leaf = (r = 0.8) => doc([shape(1, 'tri', { cx: 0, cy: 0, R: r, rot: Math.PI / 2 })])
const embed = (ids: string[], rot = 0) => doc(ids.map((id, i) => shape(i + 1, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: 0.9, rot: rot + i * 0.17 })))
const random = () => {
  let seed = 74123
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
}
afterEach(() => vi.restoreAllMocks())

function linearClusters<T>(items: { p: V2; tag: T }[], tol: number) {
  const out: { p: V2; tags: T[]; n: number }[] = []
  for (const { p, tag } of items) {
    let hit = out.find(c => dist(c.p, p) <= tol)
    if (!hit) { hit = { p: { ...p }, tags: [], n: 0 }; out.push(hit) }
    else hit.p = { x: (hit.p.x * hit.n + p.x) / (hit.n + 1), y: (hit.p.y * hit.n + p.y) / (hit.n + 1) }
    hit.n++; hit.tags.push(tag)
  }
  return out.map(({ p, tags }) => ({ p, tags }))
}

describe('ordered streaming junction clusters', () => {
  it('matches the linear reference including centroid drift and first-match ties', () => {
    const rng = random()
    for (const tol of [0, 1e-6, 0.01, 0.12]) {
      const points = Array.from({ length: 1600 }, (_, tag) => ({ p: { x: rng() * 2 - 1, y: rng() * 2 - 1 }, tag }))
      points.push(...points.slice(0, 150).map(({ p, tag }) => ({ p: { x: p.x + tol * 0.9, y: p.y }, tag })))
      expect(clusterPoints(points, tol)).toEqual(linearClusters(points, tol))
      const pairs = points.flatMap(point => [point, { p: point.p, tag: -point.tag }])
      expect(clusterPoints(pairs, tol)).toEqual(linearClusters(pairs, tol))
    }
    const drifting = Array.from({ length: 70 }, (_, tag) => ({ p: { x: tag * 0.01, y: 0 }, tag }))
    expect(clusterPoints(drifting, 0.2)).toEqual(linearClusters(drifting, 0.2))
  })
  it('retains the linear fallback for invalid tolerances and non-indexable coordinates', () => {
    const points = [{ p: { x: 1e200, y: 0 }, tag: 0 }, { p: { x: 0, y: 0 }, tag: 1 }, { p: { x: NaN, y: 1 }, tag: 2 }]
    for (const tol of [0, -1, 1e-200, Infinity, NaN]) expect(clusterPoints(points, tol)).toEqual(linearClusters(points, tol))
  })
})

describe('local intersection snapping', () => {
  it('matches eager pair enumeration for queries, exclusions, guides and radial gestures', () => {
    const rng = random()
    const d = doc([
      ...Array.from({ length: 30 }, (_, i) => shape(i + 1, i % 2 ? 'sub' : 'circle', { cx: rng() * 1.2 - 0.6, cy: rng() * 1.2 - 0.6, r: 0.1 + rng() * 0.6, did: 1, rot: 0 }, i % 7 === 0)),
      shape(31, 'segment', { x1: -0.6, y1: -0.3, x2: 0.7, y2: 0.5 }),
      shape(32, 'ray', { x: 0.1, y: -0.2, a: 0.7 }),
      shape(33, 'star', { cx: 0, cy: 0, R: 0.9, rot: 0.17, n: 7, k: 2 }),
    ])
    for (const excluded of [new Set<string>(), new Set(['s3', 's31'])]) {
      const idx = buildSnapIndex(d, excluded)
      const bodies: Curve[][] = [[{ t: 'circle', c: { x: 0, y: 0 }, r: 1 }], ...d.shapes.filter(s => !excluded.has(s.id)).map(s => R.primitives.must(s.prim).geom(s.p).curves)]
      const points: V2[] = d.shapes.filter(s => !excluded.has(s.id)).flatMap(s =>
        R.primitives.must(s.prim).geom(s.p).snaps.filter(sn => sn.kind === 'intersection').map(sn => sn.p))
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++)
        for (const a of bodies[i]) for (const b of bodies[j]) for (const p of intersect(a, b, 1e-4)) if (Math.hypot(p.x, p.y) < 1.6) points.push(p)
      const eager = { ...idx, points, intersections: undefined }
      const allPoints = vi.spyOn(idx, 'points', 'get')
      for (let i = 0; i < 250; i++) {
        const p = i < 30 && points[i] ? points[i] : { x: rng() * 3 - 1.5, y: rng() * 3 - 1.5 }
        const opts = { radius: [0.001, 0.018, 0.08][i % 3], angles: [0, Math.PI / 4, Math.PI / 2],
          ...(i % 2 ? { origin: { x: 0.1, y: -0.2 } } : {}),
          ...(i % 4 === 0 ? { radial: { center: { x: 0.2, y: 0.3 }, tangent: true } } : {}) }
        expect(snapPoint(p, idx, opts)).toEqual(snapPoint(p, eager, opts))
        const keys = [{ x: 0, y: 0 }, { x: 0.02, y: 0.015 }]
        expect(snapMove(keys, p, idx, opts.radius)).toEqual(snapMove(keys, p, eager, opts.radius))
      }
      expect(allPoints).not.toHaveBeenCalled()
    }
  })
})

describe('editor snapshot ownership and sharing', () => {
  it('shares settled shapes without letting a mutable command change its input', () => {
    const base = leaf()
    base.shapes.push(shape(2, 'circle', { cx: 0, cy: 0, r: 0.4 })); base.nextSeq++
    const settled = shareDoc(base, updateShape(base, 's1', { ...base.shapes[0].p, rot: 0.2 }))
    expect(settled.shapes[1]).toBe(base.shapes[1])
    expect(settled.shapes[0]).not.toBe(base.shapes[0])
    const command = updateShape(settled, 's2', { ...settled.shapes[1].p, r: 0.5 })
    command.shapes[0].p.rot = 0.7
    expect(settled.shapes[0].p.rot).toBe(0.2)
    expect(base.shapes[0].p.rot).toBe(Math.PI / 2)
    expect(shareDoc(base, cloneDoc(base))).toBe(base)
    expect(sameDoc(base, { ...base, ins: { text: 'abc' } })).toBe(false)
  })
  it('bounds undo history and retains only edited shape objects, with exact undo / redo / dirty state', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
    try {
      const { useStudio, isDirty } = await import('../src/ui/studio/studioStore')
      const d = doc(Array.from({ length: 2000 }, (_, i) => shape(i + 1, 'sub', { cx: 0, cy: 0, r: 0.4, did: 1, rot: i * 0.01 })))
      useStudio.getState().load()
      useStudio.setState({ doc: d, savedDoc: d, savedJson: JSON.stringify(d) })
      for (let i = 0; i < 122; i++) useStudio.getState().commit(updateShape(useStudio.getState().doc, 's1', { ...d.shapes[0].p, rot: (i + 1) * 0.002 }))
      const state = useStudio.getState()
      expect(state.undo).toHaveLength(120)
      expect(new Set([state.doc, ...state.undo].flatMap(d => d.shapes)).size).toBe(2120)
      expect(d.shapes[0].p.rot).toBe(0)
      expect(isDirty(state)).toBe(true)
      state.undoAct(); expect(useStudio.getState().doc.shapes[0].p.rot).toBe(121 * 0.002)
      state.redoAct(); expect(useStudio.getState().doc).toBe(state.doc)
      state.markSaved('d1', state.name); expect(isDirty(useStudio.getState())).toBe(false)
      const count = useStudio.getState().undo.length
      useStudio.getState().commit(cloneDoc(state.doc)); expect(useStudio.getState().undo).toHaveLength(count)
      useStudio.getState().load()
    } finally { vi.unstubAllGlobals() }
  })
})

const game = () => {
  const g = new Game()
  g.state.ward = 4; g.state.research.push('r.sub')
  g.state.upgrades['a.depth'] = 2; g.state.upgrades['rw.depth'] = 1; g.state.stars.push('s3.depth')
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  return g
}
// Full ancestry keys under the CURRENT rules, including the simultaneous
// balance work's export contract. This reference never shares converging paths.
function referenceSub(g: Game, depth: number, stack: string[], memo = new Map<string, SubInfo | null>()): (did: number) => SubInfo | null {
  return did => {
    const id = `d${did}`, d = g.state.designs[id]
    if (!d || stack.includes(id) || depth > g.stats.get('sub.depth')) return null
    const key = `${id}|${depth}|${stack.join(',')}`
    if (memo.has(key)) return memo.get(key)!
    const ctx = g.ctx()
    const a = analyze(d.doc, { ...ctx, ins: undefined, tune: (k, f) => k === 'core.sub.eff' && 'subIdentity' in ctx ? 1 : ctx.tune(k, f), sub: referenceSub(g, depth + 1, [...stack, id], memo) })
    const info = a.kind === 'generator' ? { output: a.output, total: a.total, load: a.load, expandedLoad: a.expandedLoad,
      sym: a.features.geometry!.order, geometry: a.features.geometry } : null
    memo.set(key, info)
    return info
  }
}
const contract = (a: SigilAnalysis) => ({ kind: a.kind, output: a.output, total: a.total, load: a.load, expandedLoad: (a as SigilAnalysis & { expandedLoad?: number }).expandedLoad,
  m: a.m, T: a.T, eta: a.eta, symmetry: a.symmetry, cores: a.cores, lines: a.lines, named: a.named, unknown: a.unknown,
  active: a.features.active.map(s => s.id), points: a.features.points })

describe('bounded analysis caches', () => {
  it('shares a five-level DAG and matches uncached recursion including stats / revision changes', () => {
    const g = game()
    let ids = Array.from({ length: 4 }, (_, i) => g.createDesign('leaf', leaf(0.5 + i * 0.1)))
    for (let level = 1; level < 5; level++) {
      const previous = ids
      ids = Array.from({ length: 4 }, (_, i) => g.createDesign('layer', embed(previous, i * 0.13)))
    }
    const top = g.createDesign('top', embed(ids))
    const counter = vi.spyOn(R.rules.all()[0], 'evaluate')
    const fast = g.analysisFor(top)!
    expect(counter.mock.calls.length).toBeLessThanOrEqual(21)
    const raw = analyze(g.state.designs[top].doc, { ...g.ctx(), sub: referenceSub(g, 1, [top]) })
    expect(contract(fast)).toEqual(contract(raw))
    g.state.upgrades['a.eff'] = 3; g.invalidate()
    expect(contract(g.analysisFor(top)!)).toEqual(contract(analyze(g.state.designs[top].doc, { ...g.ctx(), sub: referenceSub(g, 1, [top]) })))
    g.saveDesign('d1', leaf(0.65))
    expect(contract(g.analysisFor(top)!)).toEqual(contract(analyze(g.state.designs[top].doc, { ...g.ctx(), sub: referenceSub(g, 1, [top]) })))
  })
  it('retains the edited root guard even while the saved library is acyclic', () => {
    const g = game(), a = g.createDesign('A', leaf()), b = g.createDesign('B', embed(['d1']))
    const unsavedA = embed([b])
    // Prime another ancestry, which is allowed to borrow the saved A.
    g.analyzeDoc(unsavedA)
    expect(contract(g.analyzeDoc(unsavedA, a))).toEqual(contract(analyze(unsavedA, { ...g.ctx(), sub: referenceSub(g, 1, [a]) })))
    expect(g.analyzeDoc(unsavedA, a).kind).toBe('amplifier')
    g.saveDesign(a, unsavedA)
    expect(contract(g.analysisFor(a)!)).toEqual(contract(analyze(unsavedA, { ...g.ctx(), sub: referenceSub(g, 1, [a]) })))
    expect(g.subResolver(99, [])(1)).toBeNull()
    expect(g.subResolver(1, [a])(1)).toBeNull()
  })
  it('releases deleted geometry and bounds the retained library working set', () => {
    const g = game()
    const d = doc([shape(1, 'tri', { cx: 0, cy: 0, R: 0.8, rot: 0 }), ...Array.from({ length: 499 }, (_, i) => shape(i + 2, 'circle', { cx: 0, cy: 0, r: 0.5 }, true))])
    const privateGame = g as unknown as { cache: Map<string, unknown>; cacheWeight: number }
    for (let i = 0; i < 40; i++) { const id = g.createDesign('temporary', d); g.analysisFor(id); g.deleteDesign(id) }
    expect(privateGame.cache.size).toBe(0); expect(privateGame.cacheWeight).toBe(0)
    for (let i = 0; i < 40; i++) g.analysisFor(g.createDesign('retained', d))
    expect(privateGame.cache.size).toBeLessThan(40)
    expect(privateGame.cacheWeight).toBeLessThanOrEqual(100_000)
  })
  it('adopts only an exact saved preview in the current context', () => {
    const g = game(), d = leaf(), id = g.createDesign('saved', d), context = g.ctx(), version = g.designsKey()
    const a = g.analyzeDoc(d, id)
    expect(g.rememberAnalysis(id, d, a, context, version)).toBe(true)
    expect(g.analysisFor(id)).toBe(a)
    expect(g.rememberAnalysis(id, leaf(0.5), a, context, version)).toBe(false)
    g.saveDesign(id, leaf(0.6))
    expect(g.rememberAnalysis(id, d, a, context, version)).toBe(false)
    g.invalidate()
    expect(g.rememberAnalysis(id, leaf(0.6), a, context, g.designsKey())).toBe(false)
  })
})

describe('finite nested image composition', () => {
  it('embeds each bitmap once while retaining every transformed instance', () => {
    const b = { href: 'data:image/png;base64,example', pixels: 64, span: 1.1 }
    const layers = Array.from({ length: 128 }, (_, i) => ({ bitmap: b, n: { id: `n${i}`, ref: 'd1', c: { x: 0, y: 0 }, r: 0.4, rot: i * 0.1 } }))
    const markup = renderToStaticMarkup(createElement(BitmapContents, { layers }))
    expect((markup.match(/<image /g) ?? [])).toHaveLength(1)
    expect((markup.match(/<use /g) ?? [])).toHaveLength(128)
    expect((markup.match(/data:image\/png/g) ?? [])).toHaveLength(1)
  })
  it('shares converging references while preserving every cycle cutoff, guide and depth', () => {
    const rng = random()
    for (let k = 0; k < 12; k++) {
      const docs = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`d${i + 1}`, doc([
        ...leaf().shapes,
        ...Array.from({ length: 3 }, (_, j) => shape(j + 2, 'sub', { cx: j * 0.1, cy: 0, r: 0.3, did: 1 + Math.floor(rng() * 8), rot: rng() }, j === 2)),
      ])]))
      const shapes = embed(['d1', 'd2', 'd3']).shapes
      const expected: unknown[] = []
      const walk = (shapes: ShapeDef[], ancestors: string[], path = '') => {
        for (const s of shapes) {
          const n = R.primitives.get(s.prim)?.nested?.(s.p), id = n ? `d${n.did}` : ''
          if (!n || !docs[id] || ancestors.includes(id) || ancestors.length > 3) continue
          expected.push([`${path}/${s.id}`, id, ancestors.length, n.c, n.r, n.rot])
          walk(docs[id].shapes.filter(s => !s.guide), [...ancestors, id], `${path}/${s.id}`)
        }
      }
      walk(shapes, [])
      const plan = buildNestedDrawing(shapes, id => docs[id]), defs = new Map(plan.definitions.map(d => [d.key, d]))
      const actual: unknown[] = []
      const expand = (uses: NestedUse[], path = '') => {
        for (const n of uses) {
          const d = defs.get(n.ref)!
          actual.push([`${path}/${n.id}`, n.ref.split('/').at(-1), d.depth, n.c, n.r, n.rot])
          expand(d.children, `${path}/${n.id}`)
        }
      }
      expand(plan.roots); expect(actual).toEqual(expected)
    }
  })
  it('evicts by bytes and recency rather than retaining all image sizes', () => {
    const cache = new BitmapPool(150, 3), b = { href: 'x', pixels: 4, span: 1 }
    cache.set('a', b); cache.set('b', b); cache.get('a'); cache.set('c', b)
    expect(cache.get('b')).toBeUndefined(); expect(cache.get('a')).toBe(b)
    cache.set('large', { ...b, pixels: 20 })
    expect(cache.get('large')).toBeUndefined(); expect(cache.retainedBytes).toBeLessThanOrEqual(150)
  })
  it('cancels obsolete drawing work before allocating a DOM image', async () => {
    const signal = AbortSignal.abort()
    await expect(thumbBitmap({ doc: emptyDoc() }, () => undefined, new Map(), signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('background preview contract', () => {
  it('transfers points exactly and preserves ordinary / trial scoring without save writes', () => {
    const g = game(), child = g.createDesign('child', leaf())
    const d = doc(Array.from({ length: 96 }, (_, i) => shape(i + 1, 'sub', { did: Number(child.slice(1)), cx: 0.18 * Math.sin(i * 2.39996), cy: 0.17 * Math.cos(i * 1.719), r: 0.65, rot: 0 })))
    g.ctx() // The live precision getter updates its historical best once.
    const snapshot = serialize(g.state), engine = new PreviewEngine()
    let packed = engine.compute({ id: 1, snapshot, doc: d, namedFound: [] })
    const received = structuredClone(packed, { transfer: [packed.points.xy.buffer, packed.points.ids.buffer, packed.points.offsets.buffer] })
    expect(packed.points.xy.byteLength).toBe(0)
    expect(contract(unpackPreview(received))).toEqual(contract(g.analyzeDoc(d)))
    const trial = g.trialCheck('t.nest', d)!
    packed = engine.compute({ id: 2, doc: d, trial: 't.nest', namedFound: [] })
    expect(contract(unpackPreview(packed))).toEqual(contract(trial.a))
    expect(packed.trial?.score).toBe(trial.score)
    expect(packed.trial?.issues).toEqual(trial.issues)
    expect(serialize(g.state)).toBe(snapshot)
    g.saveDesign(child, leaf(0.6))
    packed = engine.compute({ id: 3, snapshot: serialize(g.state), doc: d, namedFound: [] })
    expect(contract(unpackPreview(packed))).toEqual(contract(g.analyzeDoc(d)))
  })
})

it('retains six-ring acceptance while highlighting one witness per angular slot', () => {
  type Pt = { id: string; c: V2; r: number; did: number }
  const oldRing = (items: Pt[], tol: number) => {
    const at = Math.max(0.01, tol * 1.5)
    for (const a of items) {
      const same = items.filter(b => Math.abs(b.r - a.r) <= tol)
      if (same.length < 6) continue
      const mean = { x: same.reduce((s, b) => s + b.c.x, 0) / same.length, y: same.reduce((s, b) => s + b.c.y, 0) / same.length }
      for (const O of [{ x: 0, y: 0 }, mean, ...items.map(b => b.c)]) for (const ref of same) {
        const d = dist(ref.c, O)
        if (d < 0.02 || d <= 1.5 * a.r) continue
        const mem = same.filter(b => Math.abs(dist(b.c, O) - d) <= tol)
        if (mem.length < 6) continue
        const ds: number[] = []
        for (const b of mem) {
          const ang = angleOf(sub(b.c, O))
          if (!ds.some(v => angleNear(ang, v, TAU, at))) ds.push(modAngle(ang))
        }
        if (ds.length >= 6 && ds.every(v => angleNear(v, ds[0], TAU / ds.length, at))) return mem.map(b => b.id)
      }
    }
    return null
  }
  const rng = random()
  for (let n = 0; n < 35; n++) {
    const d = doc(Array.from({ length: 18 }, (_, i) => {
      const a = i * TAU / 6, ring = 0.5 + (i >= 6 ? rng() * 0.1 : 0)
      return shape(i + 1, 'sub', { cx: ring * Math.cos(a), cy: ring * Math.sin(a), r: 0.15 + (n % 3 ? rng() * 0.005 : 0), did: i < 12 ? 1 : 2, rot: i * 0.017 })
    }))
    const f = buildFeatures(d, defaultContext({ precision: 0.01 }), n % 2 ? 0.03 : 0.001)
    const items = f.active.map(s => { const p = f.src.get(s.id)!.p; return { id: s.id, c: { x: p.cx, y: p.cy }, r: p.r, did: p.did } })
    let expected: string[] | null = null
    for (const a of items) { expected = oldRing(items.filter(b => b.did === a.did), f.tol); if (expected) break }
    const hit = R.named.must('named.c.six').detect(f)
    // The old search returned every member in the radial band, including
    // duplicate directions. It remains an acceptance oracle for these clean
    // six-slot rings, but no longer defines the selected highlight evidence.
    expect(Boolean(hit)).toBe(Boolean(expected))
    if (!hit) continue
    expect(hit).toHaveLength(6)
    expect(new Set(hit).size).toBe(6)
    const selected = hit.map(id => items.find(b => b.id === id)!)
    expect(selected.every(Boolean)).toBe(true)
    expect(new Set(selected.map(b => b.did)).size).toBe(1)
    const radii = selected.map(b => b.r), distances = selected.map(b => dist(b.c, { x: 0, y: 0 }))
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThanOrEqual(2 * f.tol)
    expect(Math.max(...distances) - Math.min(...distances)).toBeLessThanOrEqual(2 * f.tol)
    // These fixtures have exact sixfold directions about the origin. Check
    // every slot separately instead of sharing the production matcher.
    for (let i = 0; i < 6; i++) expect(selected.filter(b =>
      angleNear(angleOf(b.c), i * TAU / 6, TAU, Math.max(.01, f.tol * 1.5)),
    )).toHaveLength(1)
  }
})

describe('six-sibling spatial evidence', () => {
  const ring = (angles: number[], did: (i: number) => number = () => 1) => doc(angles.map((a, i) =>
    shape(i + 1, 'sub', { cx: .12 + .5 * Math.cos(a), cy: -.07 + .5 * Math.sin(a), r: .1, did: did(i), rot: i * .017 }),
  ))
  const detect = (d: SigilDoc) => R.named.must('named.c.six').detect(buildFeatures(d, defaultContext({ precision: .01 }), .001))
  const six = Array.from({ length: 6 }, (_, i) => i * TAU / 6)

  it.each([6, 7, 8, 12])('accepts a complete translated %s-slot ring with extra members in either draw order', k => {
    const d = ring([.137, ...Array.from({ length: k }, (_, i) => i * TAU / k)])
    for (const shapes of [d.shapes, [...d.shapes].reverse()]) {
      const hit = detect({ ...d, shapes })!
      // Twelve positions contain a valid six-slot subset; recognition chooses
      // the smallest complete order that satisfies this figure's minimum.
      const order = k === 12 ? 6 : k
      expect(hit).toHaveLength(order)
      expect(new Set(hit).size).toBe(order)
      expect(hit).not.toContain(d.shapes[0].id)
      const angles = hit.map(id => {
        const p = d.shapes.find(s => s.id === id)!.p
        return angleOf({ x: p.cx - .12, y: p.cy + .07 })
      })
      for (let i = 0; i < order; i++) expect(angles.filter(a =>
        angleNear(a, angles[0] + i * TAU / order, TAU, .01),
      )).toHaveLength(1)
    }
  })

  it('cannot substitute multiple references at one position for a missing angular slot', () => {
    const d = ring([...six.slice(0, 5), six[0], six[0]])
    expect(detect(d)).toBeNull()
    expect(detect({ ...d, shapes: [...d.shapes].reverse() })).toBeNull()
  })

  it('cannot assemble one ring from different referenced designs', () => {
    expect(detect(ring(six, i => i < 3 ? 1 : 2))).toBeNull()
  })
})
