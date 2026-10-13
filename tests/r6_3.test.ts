import Decimal from 'break_eternity.js'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { costRows, pinInfo, togglePin } from '../src/core/economy/pin'
import { stagePos, stagesCompleted } from '../src/core/guide/stages'

describe('research pin', () => {
  it('is empty until something is pinned, and toggles', () => {
    const g = new Game(newState())
    expect(pinInfo(g)).toBeUndefined()
    togglePin(g, 'r.square')
    expect(g.state.pin).toBe('r.square')
    togglePin(g, 'r.square')
    expect(g.state.pin).toBeUndefined()
  })

  it('reports gap, idle income and an ETA from current rates', () => {
    const g = new Game(newState())
    togglePin(g, 'r.square')
    const need = g.researchCost('r.square').insight
    g.state.res.insight = new Decimal(need).div(4)
    let info = pinInfo(g)!
    expect(info.afford).toBe(false)
    expect(info.eta).toBeNull()
    expect(info.idle).toContain('insight')
    const gap = new Decimal(need).mul(0.75).toNumber()
    vi.spyOn(g, 'rate').mockImplementation(r => new Decimal(r === 'insight' ? gap / 60 : 0))
    info = pinInfo(g)!
    expect(info.idle).toHaveLength(0)
    expect(info.eta! / 1000).toBeCloseTo(60, 3)
  })

  it('turns affordable when covered and clears once researched', () => {
    const g = new Game(newState())
    togglePin(g, 'r.square')
    g.state.res.insight = new Decimal(g.researchCost('r.square').insight).mul(2)
    const info = pinInfo(g)!
    expect(info.afford).toBe(true)
    expect(info.rows.every(r => r.gap.lte(0))).toBe(true)
    expect(g.research('r.square')).toBe(true)
    expect(pinInfo(g)).toBeUndefined()
  })

  it('cost rows split held / needed / missing', () => {
    const g = new Game(newState())
    g.state.res.insight = new Decimal(30)
    const [row] = costRows(g, { insight: 100 })
    expect(row.have.toNumber()).toBe(30)
    expect(row.need.toNumber()).toBe(100)
    expect(row.gap.toNumber()).toBe(70)
  })
})

describe('guide stages', () => {
  const steps = R.guide.all()
  it('every step belongs to one of four stages, in order', () => {
    const sorted = [...steps].sort((a, b) => a.order - b.order)
    expect(sorted.every(s => s.stage && s.stage >= 1 && s.stage <= 4)).toBe(true)
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].stage!).toBeGreaterThanOrEqual(sorted[i - 1].stage!)
  })

  it('positions a step inside its stage', () => {
    expect(stagePos(steps, 'g.draw')).toEqual({ stage: 1, index: 1, total: 5 })
    expect(stagePos(steps, 'g.altar')).toEqual({ stage: 3, index: 2, total: 6 })
    expect(stagePos(steps, 'g.improve')).toEqual({ stage: 3, index: 4, total: 6 })
    expect(stagePos(steps, 'g.star')?.stage).toBe(4)
  })

  it('reports a stage as completed only when its last step lands', () => {
    const s1 = steps.filter(s => s.stage === 1).map(s => s.id)
    expect(stagesCompleted(steps, s1.slice(0, -1), [])).toEqual([])
    expect(stagesCompleted(steps, s1.slice(0, -2), [s1[s1.length - 2]])).toEqual([])
    expect(stagesCompleted(steps, s1.slice(0, -1), [s1[s1.length - 1]])).toEqual([1])
  })
})

describe('pin auto-release', () => {
  it('stops tracking a research target once it is completed', () => {
    const g = new Game()
    const id = R.research.all().find(r => (r.levels ?? 1) === 1 && g.researchReady(r.id))!.id
    g.state.pin = id
    g.state.res = Object.fromEntries(Object.keys(g.researchCost(id)).map(k => [k, new Decimal('1e300')]))
    expect(g.research(id)).toBe(true)
    expect(g.state.pin).toBeUndefined()
  })
  it('keeps tracking a multi-level deepening until its last level', () => {
    const g = new Game()
    const def = R.research.all().find(r => (r.levels ?? 1) > 1)!
    g.state.pin = def.id
    g.state.research.push(def.id); g.state.researchLv[def.id] = (def.levels ?? 1) - 1
    expect(new Game(g.state).state.pin).toBe(def.id)
    g.state.researchLv[def.id] = def.levels!
    expect(new Game(g.state).state.pin).toBeUndefined()
  })
})

describe('fine drafting research (was the per-run precision upgrade)', () => {
  it('lowers the precision floor per level and persists through reforge', async () => {
    const { Game } = await import('../src/core/economy/game')
    const { newState } = await import('../src/core/economy/state')
    const s = newState(); s.research = [...s.research, 'r.square']
    const g = new Game(s)
    const base = g.precision()
    s.research.push('r.precision'); s.researchLv['r.precision'] = 2; g.invalidate('stats')
    expect(g.precision()).toBeCloseTo(base * 0.05 / 0.12, 9)
    s.run.manaTotal = new Decimal(1e8); g.reforge()
    expect(g.precision()).toBeCloseTo(base * 0.05 / 0.12, 9)
  })
  it('migrates old precision upgrade levels into an earth refund', async () => {
    const { serialize, deserialize } = await import('../src/core/save/save')
    const { newState } = await import('../src/core/economy/state')
    const j = JSON.parse(serialize(newState()))
    j.schema = 3; j.upgrades = { 'u.precision': 2 }; j.res.earth = '5'
    const s = deserialize(JSON.stringify(j))
    expect(s.upgrades['u.precision']).toBeUndefined()
    expect(s.res.earth.toNumber()).toBe(5 + 60 + 480)
  })
})
