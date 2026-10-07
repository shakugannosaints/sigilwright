import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { BOUNDARY_STUDIES } from '../src/content/economy/boundary-research'
import { executeTestCode } from '../src/content/testing/cheats'
import { Game } from '../src/core/economy/game'
import { actGoal, cleanGoal, goalComplete } from '../src/core/economy/goals'
import { R } from '../src/core/registry'
import { SavePartsBuilder, joinSave } from '../src/core/save/parts'
import { deserialize, exportSave, importSave, serialize, unpack } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

function graduate() {
  const g = new Game()
  g.state.ward = 6; g.state.flags.ending = 1
  g.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
  for (const r of R.research.all()) if (!r.disabled && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e400')
  g.invalidate()
  return g
}

describe('withdrawn infinity content and dormant boundary research', () => {
  it.each(BOUNDARY_STUDIES)('keeps %s defined but unavailable even after graduation with sufficient funding', id => {
    const def = R.research.must(id), g = graduate(), before = serialize(g.state)
    expect(def.disabled).toBe(true)
    expect(Object.values(def.cost).every(n => new Decimal(n).gt(0))).toBe(true)
    expect(g.researchVisible(id)).toBe(false)
    expect(g.researchReady(id)).toBe(false)
    expect(g.research(id)).toBe(false)
    expect(g.researchN(id)).toBe(0)
    expect(g.researchBulk(id).levels).toBe(0)
    expect(actGoal(g, { kind: 'research', id })).toBe(false)
    expect(serialize(g.state)).toBe(before)
    expect(g.codexEntries().research).not.toContain(`r:${id}`)
  })

  it.each(['iseedeadpeople', 'blacksheepwall', 'whosyourdaddy', 'fkxqsvivo50'])('does not grant dormant research through %s', code => {
    const g = new Game()
    expect(executeTestCode(g, code)).toBe(true)
    for (const id of BOUNDARY_STUDIES) {
      expect(g.state.research).not.toContain(id)
      expect(g.hasResearch(id)).toBe(false)
      expect(g.researchLevel(id)).toBe(0)
      expect(g.researchVisible(id)).toBe(false)
    }
    expect(g.state).not.toHaveProperty('infinity')
  })

  it('keeps the removed prototype cheat unrecognized', () => {
    const g = new Game(), before = serialize(g.state)
    expect(executeTestCode(g, 'thereisnospoon')).toBe(false)
    expect(serialize(g.state)).toBe(before)
  })

  it('ignores old receipts and restores the finite precision floor without changing valid progress', () => {
    const ordinary = graduate()
    ordinary.state.life.precisionBest = R.stats.must('precision').min!
    const s = deserialize(serialize(ordinary.state))
    s.research.push(...BOUNDARY_STUDIES)
    s.researchHistory.push(...BOUNDARY_STUDIES)
    s.life.precisionBest = 0
    const old = new Game(s)
    for (const id of BOUNDARY_STUDIES) {
      expect(old.hasResearch(id)).toBe(false)
      expect(old.researchLevel(id)).toBe(0)
      expect(old.hasResearched(id)).toBe(true)
    }
    expect(old.modifiers()).toEqual(ordinary.modifiers())
    expect(old.stats.get('precision')).toBe(ordinary.stats.get('precision'))
    expect(old.precision()).toBe(ordinary.precision())
    expect(old.precision()).toBeGreaterThan(0)
    expect(old.subTransfer()).toEqual(ordinary.subTransfer())
    expect(old.economicSubDepth()).toBe(ordinary.economicSubDepth())
    const fresh = new Game()
    fresh.state.life.precisionBest = .05
    expect(fresh.precision()).toBe(.05)
  })

  it('drops disabled tracking and queue targets while keeping unrelated goals', () => {
    const s = graduate().state, id = BOUNDARY_STUDIES[0]
    s.pin = id; s.automation.target = id
    s.automation.queue = [{ kind: 'research', id }, { kind: 'upgrade', id: 'u.slots', level: 100 }]
    const saved = serialize(s), direct = new Game(s), loaded = new Game(deserialize(saved))
    for (const g of [direct, loaded]) {
      expect(g.state.pin).toBeUndefined()
      expect(g.state.automation.target).toBe('')
      expect(g.state.automation.queue).toEqual([{ kind: 'upgrade', id: 'u.slots', level: 100 }])
      g.enqueueGoal({ kind: 'research', id })
      expect(g.state.automation.queue).toHaveLength(1)
    }
    expect(cleanGoal({ kind: 'research', id })).toBeUndefined()
    expect(goalComplete(direct, { kind: 'research', id })).toBe(true)
  })

  it('saving and reloading a native recursion no longer resets wallets or the blueprint', () => {
    const g = graduate(), local = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
    g.state.research.push(...BOUNDARY_STUDIES) // An older paid save must not bypass the block.
    const id = g.createDesign('普通回环', local)
    const doc = addShape(local, 'sub', { did: Number(id.slice(1)), cx: -.25, cy: .1, r: .35, rot: 0 }).doc
    g.addNode('sigil', 1, 2, id)
    const before = serialize(g.state), blueprint = JSON.stringify(g.state.blueprint)
    g.saveDesign(id, doc)
    const restored = new Game(importSave(exportSave(g.state)))
    restored.saveDesign(id, doc)
    expect(restored.state).not.toHaveProperty('infinity')
    expect(JSON.stringify(restored.state.blueprint)).toBe(blueprint)
    for (const [currency, amount] of Object.entries(JSON.parse(before).res)) expect(restored.state.res[currency].eq(amount as string)).toBe(true)
    expect(restored.state.research).toEqual(g.state.research)
    expect(restored.state.designs[id].doc).toEqual(doc)
  })

  it.each(['n0-before-fractal', 'n1-completed'])('imports the demonstrated %s save while preserving ordinary data', name => {
    const code = readFileSync(`docs/reviews/2026-10-07/n0-playthrough/${name}.txt`, 'utf8').trim()
    const original = JSON.parse(unpack('SW1.', code)), state = importSave(code)
    expect(original.infinity).toBeDefined()
    expect(state).not.toHaveProperty('infinity')
    expect(state.research).toEqual(original.research)
    expect(state.designs).toEqual(original.designs)
    expect(state.designOrder).toEqual(original.designOrder)
    expect(state.album).toEqual(original.album)
    expect(state.blueprint).toEqual(original.blueprint)
    for (const [currency, amount] of Object.entries(original.res)) expect(state.res[currency].eq(amount as string)).toBe(true)
    const g = new Game(state)
    expect(g.state.flags.ending).toBe(1)
    expect(g.precision()).toBeGreaterThanOrEqual(R.stats.must('precision').min!)
    for (const id of BOUNDARY_STUDIES) expect(g.hasResearch(id)).toBe(false)
    const image = { ...new SavePartsBuilder().capture(g.state), seq: 1 }
    for (const next of [importSave(exportSave(g.state)), deserialize(joinSave(image)!)]) {
      expect(next).not.toHaveProperty('infinity')
      expect(next.designs).toEqual(state.designs)
      expect(next.album).toEqual(state.album)
    }
    expect(g.simulate(1)).not.toHaveProperty('infinityInk')
  })

  it('ignores malformed withdrawn fields and never writes them back', () => {
    const g = new Game(), normal = JSON.parse(serialize(g.state))
    expect(deserialize(JSON.stringify({ ...normal, infinity: { ink: 'broken', active: null } }))).not.toHaveProperty('infinity')
    expect(JSON.parse(serialize(Object.assign(g.state, { infinity: { unlocked: true } })))).not.toHaveProperty('infinity')
  })
})
