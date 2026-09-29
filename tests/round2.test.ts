import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { buildAngles, buildSnapIndex, snapMove, snapPoint } from '../src/ui/studio/snap'
import type { GuideCtx } from '../src/core/guide/types'

const deg = (a: number) => Math.round(((a * 180) / Math.PI) * 10) / 10

describe('angle snap sets', () => {
  it('starts with 45° only and ends at 15° after the dial is maxed', () => {
    const g = new Game(newState())
    const base = buildAngles(g.snapSets())
    expect(base.map(deg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315])
    const dial = R.upgrades.must('u.dial')
    g.state.upgrades['u.dial'] = dial.max ?? 6
    const all = buildAngles(g.snapSets())
    expect(all.some(a => Math.abs(deg(a) - 15) < 0.05)).toBe(true)
    expect(all.some(a => Math.abs(deg(a) - 105) < 0.05)).toBe(true)
    // 15° is the last level
    g.state.upgrades['u.dial'] = (dial.max ?? 6) - 1
    expect(buildAngles(g.snapSets()).some(a => Math.abs(deg(a) - 15) < 0.05)).toBe(false)
  })
  it('keeps the dial through a reforge', () => {
    const g = new Game(newState())
    g.state.upgrades['u.dial'] = 3
    g.state.upgrades['u.ink'] = 5
    g.state.run.manaTotal = new Decimal(1e7)
    g.state.life.manaTotal = new Decimal(1e7)
    expect(g.canReforge()).toBe(true)
    g.reforge()
    expect(g.state.upgrades['u.dial']).toBe(3)
    expect(g.state.upgrades['u.ink'] ?? 0).toBe(0)
  })
})

describe('snapping', () => {
  const angles = buildAngles([{ divisions: 8, offset: 90 }])
  it('snaps a circle radius to tangency with the ward', () => {
    const idx = buildSnapIndex(emptyDoc())
    const c = { x: 0, y: 0.5 }
    const s = snapPoint({ x: 0.49 * Math.sin(Math.PI / 6), y: 0.5 + 0.49 * Math.cos(Math.PI / 6) }, idx, { radius: 0.03, angles, origin: c, radial: { center: c, tangent: true } })
    expect(s.kind).toBe('tangent')
    expect(Math.hypot(s.p.x - c.x, s.p.y - c.y)).toBeCloseTo(0.5, 9)
  })
  it('snaps to an equal radius of an existing circle', () => {
    let d = emptyDoc()
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: 0.3 }).doc
    const idx = buildSnapIndex(d)
    const c = { x: 0.61, y: -0.2 }
    const s = snapPoint({ x: 0.61 + 0.2, y: -0.2 + 0.215 }, idx, { radius: 0.02, angles, origin: c, radial: { center: c, tangent: false } })
    expect(s.kind).toBe('equal')
    expect(Math.hypot(s.p.x - c.x, s.p.y - c.y)).toBeCloseTo(0.3, 9)
  })
  it('tracks unlocked polar angles about the gesture start', () => {
    const idx = buildSnapIndex(emptyDoc())
    const o = { x: 0.1, y: 0.1 }
    const s = snapPoint({ x: 0.1 + 0.3, y: 0.1 + 0.29 }, idx, { radius: 0.02, angles, origin: o })
    expect(s.kind).toBe('polar')
    expect(s.deg).toBe(45)
  })
  it('holds a point snap slightly beyond the acquire radius', () => {
    const idx = buildSnapIndex(emptyDoc())
    const first = snapPoint({ x: 0.01, y: 0.005 }, idx, { radius: 0.02, angles })
    expect(first.kind).toBe('center')
    const held = snapPoint({ x: 0.028, y: 0 }, idx, { radius: 0.02, angles, prev: first })
    expect(held.kind).toBe('center')
    const released = snapPoint({ x: 0.06, y: 0.017 }, idx, { radius: 0.02, angles, prev: first })
    expect(released.kind).not.toBe('center')
  })
  it('snaps a moving shape by its own key points', () => {
    const idx = buildSnapIndex(emptyDoc())
    const r = snapMove([{ x: 0.2, y: 0.2 }], { x: -0.19, y: -0.205 }, idx, 0.02)
    expect(r.hit?.snap.kind).toBe('center')
    expect(r.d.x).toBeCloseTo(-0.2, 9)
    expect(r.d.y).toBeCloseTo(-0.2, 9)
  })
})

describe('codex news', () => {
  it('marks entries as seen and clears the badge until something new appears', () => {
    const g = new Game(newState())
    g.state.rules['st.vesica'] = 'aware'
    expect(g.codexNews('rules')).toContain('rule:st.vesica')
    g.markSeen(g.codexNews('rules'))
    expect(g.codexNews('rules')).toEqual([])
    g.state.rules['gl.junction'] = 'aware'
    expect(g.codexNews('rules')).toEqual(['rule:gl.junction'])
  })
})

describe('guide', () => {
  const ctx = (g: Game, view = 'studio', studio: Partial<GuideCtx['studio']> = {}): GuideCtx => ({
    game: g, view, fact: () => false,
    studio: { shapes: 0, hasCore: false, hasCircum: false, triSelected: false, selection: 0, ...studio },
  })
  const current = (c: GuideCtx) => [...R.guide.all()].sort((a, b) => a.order - b.order).find(s => !s.done(c))?.id
  it('covers one full loop in order', () => {
    const ids = [...R.guide.all()].sort((a, b) => a.order - b.order).map(s => s.id)
    expect(ids[0]).toBe('g.draw')
    expect(ids).toContain('g.save')
    expect(ids).toContain('g.reforge')
    expect(ids[ids.length - 1]).toBe('g.star')
    for (const s of R.guide.all()) expect(s.goalKey.startsWith('guide.')).toBe(true)
  })
  it('starts at drawing and advances as the save progresses', () => {
    const g = new Game(newState())
    expect(current(ctx(g))).toBe('g.draw')
    expect(current(ctx(g, 'studio', { shapes: 1 }))).toBe('g.undo')
    const id = g.createDesign('t', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 1, rot: Math.PI / 2 }).doc)
    expect(id).toBeTruthy()
    // a saved triangle inscribed in the ward already has its circumcircle
    expect(current(ctx(g, 'studio', { shapes: 1 }))).toBe('g.bp')
    expect(current(ctx(g, 'blueprint', { shapes: 1 }))).toBe('g.flow')
  })
})
