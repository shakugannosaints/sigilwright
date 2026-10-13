import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { paintInterval } from '../src/core/ink/pigment'
import { checkProcessingTrial, processingTrialContext } from '../src/core/ink/trials'
import { dyeCost } from '../src/core/ink/production'
import { serialize, deserialize } from '../src/core/save/save'

function drawing(amount = 0): SigilDoc {
  let d = addShape(emptyDoc(), 'circle', { cx: -.2, cy: 0, r: .5 }).doc
  d = addShape(d, 'circle', { cx: .2, cy: 0, r: .5 }).doc
  return { ...d, shapes: d.shapes.map(s => amount ? paintInterval(s, 0, 1, { steam: amount / 2 }) : s) }
}
function game() {
  const g = new Game(); g.state.flags['ink.0'] = 1; g.state.ward = 6
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 355, precision: .00001, symCap: 24, junctionCap: 40, ward: 6, subDepth: 10 } }
  g.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate(); return g
}

describe('optional fixed processing trials', () => {
  it('opens with the corresponding methods, without gating them on ordinary trial research', () => {
    const g = game()
    g.state.research = g.state.research.filter(id => !['r.trials', 'r.ink.correspondence', 'r.ink.arrays', 'r.ink.multicentre'].includes(id))
    g.invalidate()
    for (const [id, method] of [['yield', 'correspondence'], ['speed', 'arrays'], ['compound', 'multicentre']]) {
      expect(g.trialOpen('t.ink.' + id)).toBe(false)
      g.state.research.push('r.ink.' + method); g.invalidate()
      expect(g.trialOpen('t.ink.' + id)).toBe(true)
    }
    g.state.flags['ink.0'] = 0
    expect(g.trialOpen('t.ink.yield')).toBe(false)
    expect(g.submitTrial('t.ink.yield', drawing())).toBe(false)
  })
  it('uses native E/Y with fixed supply, independent of investments and reward feedback', () => {
    const g = game(), doc = drawing(100), id = 't.ink.yield', def = R.trials.must(id)
    expect(g.trialCtx(def)).toBe(processingTrialContext(def))
    const before = g.trialCheck(id, doc)!
    expect(before.issues).toEqual([])
    const row = before.processing!.rows[0]
    expect(before.score).toBeCloseTo(Math.min(5 * row.E, row.Y), 9)
    g.state.researchLv['r.ink.power'] = 16; g.state.researchLv['r.ink.production'] = 12
    g.state.upgrades['u.focus'] = 1000; g.state.res['ink.raw'] = new Decimal('1e20'); g.invalidate()
    expect(g.submitTrial(id, doc)).toBe(true)
    expect(g.trialCheck(id, doc)!.score).toBe(before.score)
    expect(g.submitTrial(id, doc)).toBe(false)
    expect(g.trialReward(id, 1e100)).toBe(1.25)
    const legacy = R.trials.all().find(t => t.kind === 'generator')!
    expect(g.trialReward(legacy.id, 1e100)).toBe(3)
  })
  it('counts shared ingredients for four equal orders rather than granting four independent supplies', () => {
    const g = game(), result = g.trialCheck('t.ink.compound', drawing(200))!, spec = R.trials.must('t.ink.compound').processing!
    expect(result.issues).toEqual([])
    const units: Record<string, number> = {}
    for (const row of result.processing!.rows) for (const [id, n] of Object.entries(dyeCost(row.recipe, 1, row.Y))) units[id] = (units[id] ?? 0) + n
    const limit = Math.min(...result.processing!.rows.map(r => spec.capacityPerMinute * r.E), ...Object.values(units).map(n => spec.materialPerMinute / n))
    expect(result.score).toBeCloseTo(limit, 9)
    expect(result.processing!.rows.every(r => r.rate === result.score)).toBe(true)
  })
  it('rejects excess pigment, hidden guide pigment, invalid intervals, references and overload', () => {
    const g = game(), d = drawing(161), id = 't.ink.yield'
    expect(g.trialCheck(id, d)!.issues.map(i => i.key)).toContain('trial.issue.budget')
    expect(g.submitTrial(id, d)).toBe(false)
    const guide = { ...drawing(160), shapes: [...drawing(160).shapes, { ...drawing(1).shapes[0], id: 'guide', seq: 3, guide: true }] }
    expect(g.trialCheck(id, guide)!.issues.map(i => i.key)).toContain('trial.issue.budget')
    const invalid = drawing(10); invalid.shapes[0].ink![0].amounts.steam = -1
    expect(g.trialCheck(id, invalid)!.issues.map(i => i.key)).toContain('trial.issue.ink')
    expect(g.trialCheck(id, invalid)!.score).toBe(0)
    const referenced = addShape(drawing(), 'sub', { did: 0, cx: 0, cy: 0, r: .1, rot: 0 }).doc
    expect(g.trialCheck(id, referenced)!.issues.map(i => i.key)).toContain('trial.issue.references')
    const tinyCapacity = { ...R.trials.must(id), capacity: .01 }
    expect(checkProcessingTrial(drawing(), tinyCapacity).issues.map(i => i.key)).toContain('trial.issue.capacity')
  })
  it('records virtual work without consuming or granting ink, and bills formal saves normally', () => {
    const g = game(), d = drawing(100), before = serialize(g.state)
    expect(g.submitTrial('t.ink.speed', d)).toBe(true)
    const previous = deserialize(before)
    for (const id of Object.keys(g.state.res)) expect(g.state.res[id].eq(previous.res[id])).toBe(true)
    expect(() => g.createDesign('虚拟试炼墨迹', d)).toThrow('ink.insufficient')
    g.state.res['ink.steam'] = new Decimal(100)
    const did = g.createDesign('实付试炼作品', d)
    expect(did).toBeTruthy(); expect(g.state.res['ink.steam'].eq(0)).toBe(true)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.trials['t.ink.speed']).toBe(g.state.trials['t.ink.speed'])
    expect(restored.trialCheck('t.ink.speed', d)!.score).toBe(g.trialCheck('t.ink.speed', d)!.score)
  })
})
