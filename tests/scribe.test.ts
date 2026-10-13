import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'

function scribeGame() {
  const g = new Game()
  g.state.ward = 2
  g.state.stars = ['s2.scribe']
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(1e100)
  return g
}

describe('scribe research choices', () => {
  it('defaults to the original cheapest-first candidate snapshot, and records automatic purchases', () => {
    const g = scribeGame()
    g.state.research.push('r.course.1.1', 'r.course.1.2')
    expect(g.state.automation.scribeOnlyKnown).toBe(false)
    const costs = new Map(R.research.all().map(r => [r.id, g.researchCost(r.id).insight ?? new Decimal(0)]))
    const bought: string[] = []
    g.bus.on('research:done', e => bought.push(e.id))
    g.tick(0.5)
    expect(bought.length).toBeGreaterThan(1)
    for (let i = 1; i < bought.length; i++) expect(costs.get(bought[i - 1])!.lte(costs.get(bought[i])!)).toBe(true)
    expect(g.state.researchHistory).toEqual(bought)
    expect(g.hasResearch('r.square')).toBe(true)
    expect(g.hasResearch('r.hex')).toBe(false)
    g.tick(0.5)
    expect(g.hasResearch('r.hex')).toBe(true)
  })

  it('blocks every first purchase while idling, including offline simulation', () => {
    const g = scribeGame(), insight = g.state.res.insight
    g.setAutomation({ scribeOnlyKnown: true })
    g.tick(0.5)
    g.simulate(120)
    expect(g.state.research).toEqual([])
    expect(g.state.researchHistory).toEqual([])
    expect(g.state.res.insight.eq(insight)).toBe(true)
    expect(g.familiarEnabled('fam.scribe')).toBe(true)
  })

  it('lets a manual first purchase authorize later levels of that entry, with no duplicates', () => {
    const g = scribeGame(), id = 'r.d.incircle'
    g.state.rules['st.incircle'] = 'mastered'
    g.setAutomation({ scribeOnlyKnown: true })
    expect(g.research(id)).toBe(true)
    g.tick(0.5)
    expect(g.researchLevel(id)).toBe(2)
    expect(g.state.research).toEqual([id])
    g.simulate(120)
    expect(g.researchMaxed(id)).toBe(true)
    expect(g.state.researchHistory).toEqual([id])
    expect(g.hasResearch('r.square')).toBe(false)
  })

  it.each(['r.hex', 'r.d.incircle', 'r.ley', 'r.square', 'r.unknown'])('failed first research of %s never authorizes automation', id => {
    const g = scribeGame()
    g.setAutomation({ scribeOnlyKnown: true })
    if (id === 'r.square') for (const cur of Object.keys(g.state.res)) g.state.res[cur] = new Decimal(0)
    expect(g.research(id)).toBe(false)
    expect(g.hasResearched(id)).toBe(false)
    g.tick(0.5)
    expect(g.state.researchHistory).toEqual([])
  })

  it('keeps prerequisite checks and leaves newly unlocked entries to the player', () => {
    const g = scribeGame()
    g.state.research.push('r.course.1.1', 'r.course.1.2')
    g.state.researchHistory = ['r.hex']
    g.setAutomation({ scribeOnlyKnown: true })
    g.tick(0.5)
    expect(g.hasResearch('r.hex')).toBe(false)
    expect(g.research('r.square')).toBe(true)
    g.tick(0.5)
    expect(g.hasResearch('r.hex')).toBe(true)
    g.simulate(10)
    expect(g.hasResearch('r.segment')).toBe(false)
  })

  it('still requires an affordable next level and a discovered rule', () => {
    const g = scribeGame(), id = 'r.d.incircle'
    g.state.rules['st.incircle'] = 'mastered'
    g.setAutomation({ scribeOnlyKnown: true })
    expect(g.research(id)).toBe(true)
    g.state.res.insight = new Decimal(0)
    g.tick(0.5)
    expect(g.researchLevel(id)).toBe(1)
    g.state.res.insight = new Decimal(1e100)
    g.state.rules['st.incircle'] = 'unknown'
    g.tick(0.5)
    expect(g.researchLevel(id)).toBe(1)
  })

  it('can opt out and then restrict the entries already acquired automatically', () => {
    const g = scribeGame()
    g.setAutomation({ scribeOnlyKnown: true })
    g.tick(0.5)
    expect(g.hasResearch('r.square')).toBe(false)
    g.setAutomation({ scribeOnlyKnown: false })
    g.tick(0.5)
    expect(g.hasResearched('r.square')).toBe(true)
    g.setAutomation({ scribeOnlyKnown: true })
    g.tick(0.5)
    expect(g.hasResearch('r.hex')).toBe(false)
    expect(g.state.automation.clockProtectAscend).toBe(true)
  })

  it.each(['disabled', 'unlit'])('a %s scribe cannot advance known research', reason => {
    const g = scribeGame(), id = 'r.d.incircle'
    g.state.rules['st.incircle'] = 'mastered'
    g.setAutomation({ scribeOnlyKnown: true })
    expect(g.research(id)).toBe(true)
    if (reason === 'disabled') g.setFamiliarEnabled('fam.scribe', false)
    else g.state.stars = []
    g.simulate(10)
    expect(g.researchLevel(id)).toBe(1)
  })
})

describe('research history save compatibility', () => {
  it('seeds old saves from currently owned research and keeps unrestricted automation by default', () => {
    const old = JSON.parse(serialize(newState()))
    delete old.researchHistory
    delete old.automation.scribeOnlyKnown
    old.research = ['r.square', 'r.d.incircle']
    old.researchLv = { 'r.d.incircle': 3 }
    const g = new Game(deserialize(JSON.stringify(old)))
    expect(g.state.automation.scribeOnlyKnown).toBe(false)
    expect(g.state.automation.clockProtectAscend).toBe(true)
    expect(g.state.researchHistory).toEqual(old.research)
    expect(g.researchLevel('r.d.incircle')).toBe(3)
  })

  it('merges current research into valid saved history, preserving unknown IDs and removing duplicates', () => {
    const save = JSON.parse(serialize(newState()))
    save.research = ['r.square']
    save.researchHistory = ['r.future', 'r.d.incircle', 'r.d.incircle']
    const s = deserialize(JSON.stringify(save))
    expect(s.researchHistory).toEqual(['r.future', 'r.d.incircle', 'r.square'])
    expect(new Game(s).hasResearched('r.d.incircle')).toBe(true)
    expect(new Game(s).hasResearch('r.d.incircle')).toBe(false)
  })

  it.each([42, null])('rejects a malformed research-history member %s before adopting a save', invalid => {
    const save = JSON.parse(serialize(newState()))
    save.researchHistory = ['r.square', invalid]
    expect(() => deserialize(JSON.stringify(save))).toThrow('incompatible save: researchHistory')
  })

  it('keeps the restriction and history through a share-code round trip', () => {
    const g = scribeGame()
    g.setAutomation({ scribeOnlyKnown: true })
    expect(g.research('r.square')).toBe(true)
    const back = new Game(importSave(exportSave(g.state)))
    back.tick(0.5)
    expect(back.state.automation.scribeOnlyKnown).toBe(true)
    expect(back.state.researchHistory).toEqual(['r.square'])
    expect(back.hasResearch('r.hex')).toBe(false)
  })
})
