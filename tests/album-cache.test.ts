import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import type { AlbumEntry } from '../src/core/economy/types'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { albumCheck, albumCommission, albumNextStage, albumSlotsOpen, enshrine, unenshrine } from '../src/content/economy/chapter6'
import { graduationHex } from '../src/content/testing/graduationPresets'
import { goalProgress } from '../src/core/economy/goals'
import { referenceAlbumCheck } from './reference/album-check'

afterEach(() => vi.restoreAllMocks())
function setup() {
  const g = new Game()
  g.state.ward = 6
  g.state.research = R.research.all().filter(r => (r.levels ?? 1) === 1).map(r => r.id)
  g.state.upgrades['u.capacity'] = 24
  for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
  g.invalidate()
  return g
}
const circle = (r = .3) => addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r }).doc
const sub = (id: string, doc = circle()) => addShape(doc, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .6, rot: .2 }).doc
function snapshot(g: Game, did: string, slot = 0): AlbumEntry {
  return { id: `work-${g.state.album.length}`, did, doc: structuredClone(g.state.designs[did].doc),
    name: did, slot, stage: 3, P: 1, sig: [], named: [], at: 0 }
}
function sameCheck(g: Game, did: string, slot = 1, stage?: number) {
  const actual = albumCheck(g, did, slot, stage)
  expect(actual).toEqual(referenceAlbumCheck(g, did, slot, stage))
  return actual!
}

describe('album facts and content identity reuse', () => {
  it.each([12, 32, 64, 128])('reuses geometric summaries across an unfunded %i-design goal scan', n => {
    const g = setup()
    for (let i = 0; i < n; i++) g.createDesign(`candidate ${i}`, circle(.1 + i / 1000))
    const goal = { kind: 'album' as const, id: '', slot: 0, stage: 3 }
    expect(goalProgress(g, goal).ready).toBe(false)
    const solve = vi.spyOn(g, 'analysisFor'), geom = vi.spyOn(R.primitives.must('circle'), 'geom')
    expect(goalProgress(g, goal).ready).toBe(false)
    expect(solve).not.toHaveBeenCalled()
    expect(geom).not.toHaveBeenCalled()
    expect(sameCheck(g, g.state.designOrder[0], 0, 3).geometryOk).toBe(false)
  })

  it.each([false, true])('uses one identity pool across renames and wallet changes (legacy ID: %s)', legacy => {
    const g = setup()
    for (let i = 0; i < 32; i++) g.createDesign(`candidate ${i}`, circle(.1 + i / 100))
    if (legacy) {
      const id = g.createDesign('legacy alias of first candidate', g.state.designs[g.state.designOrder[0]].doc)
      g.state.designs['el-fire'] = { ...g.state.designs[id], id: 'el-fire' }
      delete g.state.designs[id]
      g.state.designOrder = g.state.designOrder.map(did => did === id ? 'el-fire' : did)
      g.invalidate('flow')
    }
    g.state.album.push(snapshot(g, g.state.designOrder[0]))
    for (const id of g.state.designOrder) sameCheck(g, id)
    if (legacy) expect(sameCheck(g, 'el-fire').clash).toHaveLength(1)
    const solve = vi.spyOn(g, 'analysisFor'), geom = vi.spyOn(R.primitives.must('circle'), 'geom')
    g.renameDesign(g.state.designOrder[1], 'renamed')
    g.state.res.insight = new Decimal('1e20')
    for (const id of g.state.designOrder) albumCheck(g, id, 1)
    expect(solve).not.toHaveBeenCalled()
    expect(geom).not.toHaveBeenCalled()
  })

  it('invalidates child aliases, deleted references and frozen snapshot edits', () => {
    const g = setup(), ca = g.createDesign('child A', circle()), cb = g.createDesign('child B', circle())
    const a = g.createDesign('parent A', sub(ca)), b = g.createDesign('parent B', sub(cb))
    g.state.album.push(snapshot(g, a))
    expect(sameCheck(g, b).clash).toHaveLength(1)
    g.saveDesign(cb, circle(.4))
    expect(sameCheck(g, b).clash).toHaveLength(0)
    g.saveDesign(ca, circle(.4))
    expect(sameCheck(g, b).clash).toHaveLength(1)
    g.deleteDesign(cb)
    expect(sameCheck(g, b).clash).toHaveLength(0)
    g.state.album[0].doc = structuredClone(g.state.designs[b].doc)
    expect(sameCheck(g, b).clash).toHaveLength(1)
    // Snapshot documents are public data: detect an in-place edit too.
    g.state.album[0].doc.shapes[0].p.r = .41
    expect(sameCheck(g, b).clash).toHaveLength(0)
  })

  it('preserves bounded cyclic equivalence and missing-reference behavior', () => {
    const g = setup()
    const missingA = g.createDesign('missing A', sub('d1000')), missingB = g.createDesign('missing B', sub('d1001'))
    g.state.album.push(snapshot(g, missingA))
    expect(sameCheck(g, missingB).clash).toHaveLength(0)
    const a = g.createDesign('cycle A', emptyDoc()), b = g.createDesign('cycle B', emptyDoc())
    g.saveDesign(a, sub(a)); g.saveDesign(b, sub(b))
    // The original global cyclic fallback gives missing children one terminal identity.
    expect(sameCheck(g, missingB).clash).toHaveLength(1)
    g.state.album = [snapshot(g, a)]
    expect(sameCheck(g, b).clash).toHaveLength(1)
    g.saveDesign(b, sub(b, circle(.4)))
    expect(sameCheck(g, b).clash).toHaveLength(0)
    const negative = g.createDesign('legacy negative reference', sub('d-1'))
    sameCheck(g, negative)
  })

  it('invalidates automatic review readiness when only a recognized snapshot changes', () => {
    const g = setup()
    for (const id of ['r.d.incircle', 'r.d.rotation']) {
      g.state.research.push(id); g.state.researchLv[id] = R.research.must(id).levels!
    }
    g.invalidate()
    const did = g.createDesign('ready candidate', graduationHex())
    g.state.flags['album.1.3'] = 1; g.state.flags['album.2.3'] = 1
    g.state.album = [{ ...snapshot(g, did, 1), did: 'previous-source' }]
    const ready = () => {
      const actual = Game.readyGoalChecks.some(check => check(g))
      const slots = Array.from({ length: Math.min(7, albumSlotsOpen(g)) }, (_, slot) => ({ slot, stage: albumNextStage(g, slot) }))
        .filter(x => !g.state.flags[`album.${x.slot}.${x.stage}`])
      const reference = slots.some(x => Object.values(g.state.designs).some(d => referenceAlbumCheck(g, d.id, x.slot)?.ok))
      expect(actual).toBe(reference)
      return actual
    }
    expect(ready()).toBe(false)
    g.state.album[0].doc = circle(.42)
    expect(ready()).toBe(false)
    for (const [res, amount] of Object.entries(albumCommission(g, 0))) g.state.res[res] = amount
    expect(ready()).toBe(true)
    g.state.res.insight = new Decimal(0)
    expect(ready()).toBe(false)
    for (const [res, amount] of Object.entries(albumCommission(g, 0))) g.state.res[res] = amount
    expect(ready()).toBe(true)
    g.state.album[0].doc = structuredClone(g.state.designs[did].doc)
    expect(ready()).toBe(false)
  })

  it('rechecks context, requested stages, recognition and payment while keeping output arrays private', () => {
    const g = new Game()
    g.state.ward = 6; g.state.research.push('r.pent', 'r.sub', 'r.itri', 'r.rose')
    for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
    for (const id of ['r.d.incircle', 'r.d.rotation']) {
      g.state.research.push(id); g.state.researchLv[id] = R.research.must(id).levels!
    }
    g.state.upgrades['u.capacity'] = 24; g.invalidate()
    const did = g.createDesign('incircle', graduationHex())
    const before = sameCheck(g, did, 0, 3)
    expect(before.geometryOk, JSON.stringify({ P: before.P, reqs: before.reqs })).toBe(true)
    expect(before.ok).toBe(false)
    before.sig.push('changed externally'); before.named.push('changed externally')
    for (const [res, amount] of Object.entries(albumCommission(g, 0))) g.state.res[res] = amount
    expect(sameCheck(g, did, 0, 3).ok).toBe(true)
    g.state.res.insight = new Decimal(0)
    expect(sameCheck(g, did, 0, 3).ok).toBe(false)
    expect(sameCheck(g, did, 0, 2).ok).toBe(true)
    expect(enshrine(g, did, 0, 2)).toBe(true)
    sameCheck(g, did, 0)
    for (const [res, amount] of Object.entries(albumCommission(g, 0))) g.state.res[res] = amount
    expect(enshrine(g, did, 0, 3)).toBe(true)
    expect(g.state.res.insight.eq(0)).toBe(true)
    // The newly earned grade raises the junction cap. A legitimate quality
    // improvement can replace its snapshot once, without a second commission.
    const reviewed = sameCheck(g, did, 0, 3), score = g.state.album[0].P
    expect(reviewed.reqs.find(r => r.key === 'album.req.better')?.ok).toBe(reviewed.P > score)
    if (reviewed.P > score) expect(enshrine(g, did, 0, 3)).toBe(true)
    expect(g.state.res.insight.eq(0)).toBe(true)
    expect(sameCheck(g, did, 0, 3).ok).toBe(false)
    unenshrine(g, g.state.album[0].id)
    expect(sameCheck(g, did, 0, 3).ok).toBe(true)
    g.state.rules['st.incircle'] = 'unknown'; g.invalidate('stats')
    expect(sameCheck(g, did, 0, 3).geometryOk).toBe(false)
    g.state.rules['st.incircle'] = 'mastered'; g.invalidate('stats')
    expect(sameCheck(g, did, 0, 3).geometryOk).toBe(true)
    g.saveDesign(did, emptyDoc())
    expect(sameCheck(g, did, 0, 3).geometryOk).toBe(false)
  })

  it('keeps cached facts equal to the original check over document, slot and stage variations', () => {
    const g = setup()
    const docs: SigilDoc[] = [circle(.2), circle(.4), graduationHex(1)]
    const ids = docs.map((doc, i) => g.createDesign(`variation ${i}`, doc))
    g.state.album.push(snapshot(g, ids[0]), { ...snapshot(g, ids[1]), id: 'legacy', slot: undefined })
    for (const id of ids) for (const slot of [0, 1, 2, 6, 7, -1, 1.5]) for (const stage of [undefined, 1, 2, 3]) sameCheck(g, id, slot, stage)
  })
})
