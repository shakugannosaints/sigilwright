import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { BAL } from '../src/content/economy/balance'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { buildAngles, buildSnapIndex, snapMove, snapPoint } from '../src/ui/studio/snap'
import type { GuideCtx } from '../src/core/guide/types'

const deg = (a: number) => Math.round(((a * 180) / Math.PI) * 10) / 10

describe('angle snap sets', () => {
  const has = (g: Game, d: number) => buildAngles(g.snapSets()).some(a => Math.abs(deg(a) - d) < 0.05)
  it('starts with 45° only; drafting research adds divisions, 15° last', () => {
    const g = new Game(newState())
    expect(buildAngles(g.snapSets()).map(deg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315])
    g.state.research.push('r.hex', 'r.div6')
    expect(has(g, 30)).toBe(true) // 60° steps from 12 o'clock: 90 ± 60
    expect(has(g, 15)).toBe(false)
    const div24 = R.research.must('r.div24')
    expect(div24.requires).toEqual(expect.arrayContaining(['r.div12', 'r.div16']))
    g.state.research.push('r.div24')
    expect(has(g, 15)).toBe(true)
    expect(has(g, 105)).toBe(true)
  })
  it('keeps drafting research through a reforge', () => {
    const g = new Game(newState())
    g.state.research.push('r.hex', 'r.div6')
    g.state.upgrades['u.ink'] = 5
    g.state.run.manaTotal = new Decimal(BAL.reforge.firstThreshold)
    g.state.life.manaTotal = new Decimal(BAL.reforge.firstThreshold)
    expect(g.canReforge()).toBe(true)
    g.reforge()
    expect(g.hasResearch('r.div6')).toBe(true)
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
    g.state.rules['st.vesica'] = 'mastered'
    expect(g.codexNews('rules')).toContain('rule:st.vesica')
    g.markSeen(g.codexNews('rules'))
    expect(g.codexNews('rules')).toEqual([])
    g.state.rules['gl.junction'] = 'mastered'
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
    // saving files the design into the library; the player drags it into the blueprint
    expect(g.state.blueprint.nodes.some(n => n.type === 'sigil')).toBe(false)
    expect(current(ctx(g, 'blueprint', { shapes: 1 }))).toBe('g.place')
    expect(g.addNode('sigil', 0, 0, id)).toBeTruthy()
    expect(current(ctx(g, 'blueprint', { shapes: 1 }))).toBe('g.storage')
  })
  it('teaches editing and improving while the altar gathers insight', () => {
    const ids = [...R.guide.all()].sort((a, b) => a.order - b.order).map(s => s.id)
    expect(ids.indexOf('g.place')).toBe(ids.indexOf('g.bp') + 1)
    expect(ids.indexOf('g.edit')).toBe(ids.indexOf('g.altar') + 1)
    expect(ids.indexOf('g.improve')).toBe(ids.indexOf('g.edit') + 1)
    expect(ids.indexOf('g.projects')).toBe(ids.indexOf('g.improve') + 1)
    expect(ids.indexOf('g.research')).toBe(ids.indexOf('g.projects') + 1)
    const step = R.guide.must('g.edit')
    const g = new Game(newState())
    const c = ctx(g, 'blueprint')
    expect(step.done(c)).toBe(false)
    expect(step.done({ ...c, fact: f => f === 'edit' })).toBe(true)
  })
})
