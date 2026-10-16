import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'

afterEach(() => vi.restoreAllMocks())

function clockGame() {
  const g = new Game(newState(1_000_000))
  g.state.flags.started = 1
  g.state.stars = ['s2.clock']
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, f.id === 'fam.clock']))
  g.state.automation.clockProtectAscend = false
  g.state.designs.d2 = { id: 'd2', name: 'Triangle', rev: 1, created: 1, updated: 1, history: [],
    doc: { shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .6, rot: 0 } }], nextSeq: 2 } }
  g.state.designOrder = ['d2']; g.state.nextId = 3
  g.state.rules['core.tri'] = 'mastered'
  g.state.blueprint.nodes.push({ id: 'n2', type: 'sigil', design: 'd2', x: 0, y: 0, cfg: { combined: 1 } })
  g.state.blueprint.links.push({ id: 'l1', from: 'n2', fromPort: 'out', to: 'n1', toPort: 'in' })
  return g
}

function compareWithPulses(g: Game, seconds: number) {
  vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
  // Direct fixture edits must reach the live caches before comparing a reloaded copy.
  g.invalidate()
  const reference = new Game(deserialize(serialize(g.state)))
  const resets: number[] = [], expectedResets: number[] = []
  g.bus.on('reforge', () => resets.push(g.state.life.playTime))
  reference.bus.on('reforge', () => expectedResets.push(reference.state.life.playTime))
  const before = reference.state.life.playTime
  for (let t = 0; t < seconds; t += .5) reference.tick(Math.min(.5, seconds - t), 0)
  g.simulate(seconds)
  expect(resets).toEqual(expectedResets)
  expect(g.state.life.playTime).toBeCloseTo(before + seconds, 8)
  // Event batching changes Decimal addition order, but never the settlement policy.
  const close = (a: Decimal, b: Decimal) => expect(a.sub(b).abs().div(b.abs().max(1)).toNumber()).toBeLessThan(1e-9)
  for (const id of Object.keys(reference.state.res)) close(g.state.res[id], reference.state.res[id])
  close(g.state.run.manaTotal, reference.state.run.manaTotal)
  close(g.state.life.manaTotal, reference.state.life.manaTotal)
  close(g.state.life.stardustTotal, reference.state.life.stardustTotal)
  close(g.state.prestige.dustCycle, reference.state.prestige.dustCycle)
  expect(g.state.upgrades).toEqual(reference.state.upgrades)
  expect(g.state.flags).toEqual(reference.state.flags)
  expect(g.state.run.time).toBeCloseTo(reference.state.run.time, 8)
  close(Decimal.pow(10, g.state.run.peakLg ?? 0), Decimal.pow(10, reference.state.run.peakLg ?? 0))
  close(Decimal.pow(10, g.state.run.clockPeakLg ?? 0), Decimal.pow(10, reference.state.run.clockPeakLg ?? 0))
}

describe('offline clock event scheduling', () => {
  it('settles eight hours of ineligible production without 57,600 empty clock pulses', () => {
    const g = clockGame(), actions = vi.spyOn(g, 'runFamiliars')
    compareWithPulses(g, 28800)
    expect(actions.mock.calls.length).toBeLessThan(10)
    expect(g.state.flags.altar).toBe(1)
  })

  it('applies newly visible curio floors at the same altar boundary for offline, large and sub-frame ticks', () => {
    const g = clockGame()
    g.state.familiars['fam.clock'] = false
    g.state.named = { 'named.c.trio': 1, 'named.c.eye': 1 }
    g.state.upgrades['u.ink'] = 20; g.invalidate()
    const initial = serialize(g.state), states = []
    for (const dt of [60, 5, .125]) {
      const run = new Game(deserialize(initial)), opened: number[] = []
      run.bus.on('unlock', ({ what }) => { if (what === 'altar') opened.push(run.state.life.playTime) })
      for (let t = 0; t < 60; t += dt) run.tick(Math.min(dt, 60 - t), dt === 60 ? 0 : dt)
      expect(run.state.flags.altar).toBe(1)
      expect(run.state.upgrades['u.aff.fire']).toBe(2)
      expect(run.state.upgrades['u.condense']).toBe(1)
      states.push({ run, opened })
    }
    for (const { run, opened } of states.slice(1)) {
      expect(opened).toEqual(states[0].opened)
      expect(run.state.upgrades).toEqual(states[0].run.state.upgrades)
      for (const id of Object.keys(run.state.res)) expect(run.state.res[id].sub(states[0].run.state.res[id]).abs().div(states[0].run.state.res[id].abs().max(1)).toNumber()).toBeLessThan(1e-9)
    }
  })

  it('opens an already-funded altar on its next clock boundary even after production stops', () => {
    const g = new Game(newState(1_000_000))
    g.state.life.manaTotal = new Decimal(40); g.state.automationPhase = .25
    g.tick(.125)
    expect(g.state.flags.altar).toBeUndefined()
    g.tick(.125)
    expect(g.state.flags.altar).toBe(1)
  })

  it('restores an already-visible earned floor from a partial clock phase even without production', () => {
    const g = new Game(newState(1_000_000))
    g.state.flags.altar = 1; g.state.run.manaTotal = new Decimal(100)
    g.state.named = { 'named.c.eye': 1 }; g.state.automationPhase = .25
    g.tick(2, 0)
    expect(g.state.upgrades['u.condense']).toBe(1)
    expect(g.state.automationPhase).toBe(.25)
  })

  it('waits forever when an ineligible clock has no production', () => {
    const g = new Game(newState(1_000_000))
    expect(R.familiars.must('fam.clock').nextIn!(g)).toBe(Infinity)
  })

  it('waits for an actual one-unit reward after already claimed prestige', () => {
    const g = clockGame()
    g.state.run.manaTotal = new Decimal(1e6)
    g.state.prestige.dustClaimed = new Decimal(1e6)
    expect(g.canReforge()).toBe(false)
    expect(R.familiars.must('fam.clock').nextIn!(g)).toBeGreaterThan(28800)
  })

  it('keeps other automatic purchases active while the clock waits', () => {
    const g = clockGame()
    g.state.stars.push('s.ink')
    g.state.familiars['fam.ink'] = true
    g.state.res.mana = new Decimal(1000)
    compareWithPulses(g, 120)
    expect(g.state.upgrades['u.ink']).toBeGreaterThan(0)
  })

  it('keeps the first eligible pulse and subsequent falling-peak resets', () => {
    const g = clockGame(), layer = R.prestige.must('reforge')
    const required = layer.amountForGain!(g.state, g.stats, new Decimal(1), g.crystallizationFactor())
    g.state.run.manaTotal = required.sub(g.rate('mana').mul(3.2))
    g.state.run.time = 60
    g.state.run.clockPeakLg = 10
    compareWithPulses(g, 120)
    expect(g.state.life.reforges).toBeGreaterThan(0)
  })

  it('retains the 30-second minimum and partial familiar phase', () => {
    const g = clockGame()
    g.state.run.manaTotal = new Decimal(1e10)
    g.state.run.time = 28
    g.state.automationPhase = .25
    g.state.run.clockPeakLg = 10
    compareWithPulses(g, 10)
    expect(g.state.life.reforges).toBeGreaterThan(0)
  })

  it('still observes an interior prestige peak when a long interval has no active clock', () => {
    const g = clockGame()
    g.state.familiars['fam.clock'] = false
    g.state.flags.altar = 1
    g.state.upgrades['u.condense'] = 400
    g.invalidate()
    g.state.run.manaTotal = g.rate('mana').mul(60)
    g.state.run.time = 300
    expect(g.canReforge()).toBe(true)
    compareWithPulses(g, 600)
    expect(g.reforgePeak().gt(g.reforgeRate())).toBe(true)
  })
})
