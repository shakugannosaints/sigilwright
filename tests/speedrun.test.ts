import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { BAL } from '../src/content/economy/balance'
import { newSpeedrun, speedrunTime } from '../src/core/economy/speedrun'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'
import { SaveSlots, saveSlotKey } from '../src/core/save/slots'
import { togglePin } from '../src/core/economy/pin'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { enshrine, unenshrine } from '../src/content/economy/chapter6'
import { graduationHex, graduationSamples } from '../src/content/testing/graduationPresets'

const fresh = () => new Game(newState(1000, 'speedrun'))
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc
const steps = (g: Game) => g.state.speedrun!.steps
const last = (g: Game) => steps(g).at(-1)!

describe('speedrun operations and persistence', () => {
  it('starts only marked saves and records foreground time independently of the tick cap', () => {
    const g = fresh()
    expect(steps(g)).toMatchObject([{ seq: 1, at: 0, source: 'system', actions: [{ type: 'start' }] }])
    g.tick(5, 17.25)
    expect(g.state.speedrun!.elapsed).toBe(17.25)
    expect(g.state.life.playTime).toBe(5)
    const run = serialize(g.state)
    expect(g.simulate(3600)).toEqual({})
    expect(serialize(g.state)).toBe(run)
    const normal = new Game()
    normal.tick(1)
    normal.buyUpgrade('missing')
    expect(normal.state.speedrun).toBeUndefined()
    expect(speedrunTime(3661.29)).toBe('01:01:01.2')
  })
  it('excludes failed purchases and combines bulk levels with their actual paid cost', () => {
    const g = fresh()
    expect(g.buyUpgrade('u.ink')).toBe(false)
    expect(steps(g)).toHaveLength(1)
    g.state.res.mana = new Decimal(1e6)
    const before = g.state.res.mana
    g.tick(2)
    expect(g.buyUpgradeN('u.ink', 10)).toBe(10)
    expect(steps(g)).toHaveLength(2)
    expect(last(g)).toMatchObject({ seq: 2, at: 2, source: 'player', actions: [{ type: 'upgrade', data: { id: 'u.ink', from: 0, to: 10 } }] })
    const cost = last(g).actions[0].data.cost as Record<string, string>
    expect(new Decimal(cost.mana).eq(before.sub(g.state.res.mana))).toBe(true)
    g.buyUpgradeN('u.ink', 0)
    expect(steps(g)).toHaveLength(2)
  })
  it('records research, stars, preferences and permanent progress through a reset', () => {
    const g = fresh()
    for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(1e8)
    g.state.flags.altar = 1
    expect(g.research('r.square')).toBe(true)
    expect(last(g).actions[0]).toMatchObject({ type: 'research', data: { id: 'r.square', level: 1 } })
    expect(g.lightStar('s.dawn')).toBe(true)
    expect(last(g).actions[0]).toMatchObject({ type: 'star', data: { id: 's.dawn' } })
    const n = steps(g).length
    expect(g.research('r.square')).toBe(false)
    expect(g.lightStar('s.dawn')).toBe(false)
    expect(steps(g)).toHaveLength(n)
    g.setFamiliarEnabled('fam.ink', false)
    g.setFamiliarEnabled('fam.ink', false)
    g.setAutomation({ scribeOnlyKnown: true })
    g.setAutomation({ scribeOnlyKnown: true })
    togglePin(g, 'r.hex')
    expect(steps(g).slice(n).map(s => s.actions[0].type)).toEqual(['familiar', 'automation', 'pin'])
    g.tick(5)
    g.state.run.manaTotal = new Decimal(BAL.reforge.firstThreshold)
    expect(g.reforge().gt(0)).toBe(true)
    expect(last(g).actions[0].type).toBe('reforge')
    expect(g.state.speedrun!.elapsed).toBe(5)
    expect(steps(g)).toHaveLength(n + 4)
  })
  it('marks automation passes and retains every successful level in one step', () => {
    const g = fresh()
    g.state.stars = ['s.dawn', 's.ink']
    g.state.res.mana = new Decimal(10000)
    g.invalidate()
    g.runFamiliars()
    expect(steps(g)).toHaveLength(2)
    expect(last(g).source).toBe('automation')
    expect(last(g).actions).toHaveLength(1)
    expect(last(g).actions[0].data.to).toBe(g.state.upgrades['u.ink'])
    g.state.res.mana = new Decimal(0)
    g.runFamiliars()
    expect(steps(g)).toHaveLength(2)
  })
  it('records complete saved geometry rather than draft edits, same saves or renaming', () => {
    const g = fresh(), doc = triangle()
    g.state.studioDraft = { doc, name: '草稿' } as typeof g.state.studioDraft
    expect(steps(g)).toHaveLength(1)
    const id = g.createDesign('成品', doc)
    const snapshot = JSON.stringify(last(g).actions[0].data.doc)
    g.saveDesign(id, doc, '改名')
    expect(steps(g)).toHaveLength(2)
    const changed = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.6 }).doc
    g.saveDesign(id, changed)
    expect(last(g).actions[0]).toMatchObject({ type: 'design-save', data: { id, name: '改名' } })
    expect(JSON.stringify(last(g).actions[0].data.doc)).toBe(JSON.stringify(changed))
    expect(JSON.stringify(steps(g)[1].actions[0].data.doc)).toBe(snapshot)
    g.deleteDesign(id)
    expect(last(g).actions[0].type).toBe('design-delete')
    const n = steps(g).length
    g.deleteDesign(id)
    expect(steps(g)).toHaveLength(n)
  })
  it('tracks node, link, configuration and undo changes but excludes visual positions', () => {
    const g = fresh(), id = g.createDesign('炎', triangle())
    const node = g.addNode('sigil', 0, 0, id)!
    const n = steps(g).length
    g.moveNode(node, 44, 88)
    g.setBlueprint({ ...g.state.blueprint, nodes: g.state.blueprint.nodes.map(x => ({ ...x, x: x.x + 10 })) })
    expect(steps(g)).toHaveLength(n)
    const wire = g.connect(node, 'fire', 'n1', 'in')!
    expect(wire).toBeTruthy()
    expect(last(g).actions[0].type).toBe('connect')
    expect(g.connect(node, 'fire', 'n1', 'in')).toBe(wire)
    const connected = structuredClone(g.state.blueprint)
    g.disconnect([wire])
    expect(last(g).actions[0].type).toBe('disconnect')
    g.disconnect([wire])
    g.setBlueprint(connected)
    expect(last(g).actions[0].type).toBe('blueprint')
    g.state.research.push('r.splitter')
    const splitter = g.addNode('splitter', 0, 0)!
    g.setNodeCfg(splitter, { w1: 2 })
    const count = steps(g).length
    g.setNodeCfg(splitter, { w1: 2 })
    g.connect('missing', 'out', 'n1', 'in')
    g.removeNodes(['missing'])
    expect(steps(g)).toHaveLength(count)
    g.removeNodes([splitter])
    expect(last(g).actions[0].type).toBe('node-remove')
  })
  it('records committed ley layouts and improving trial submissions, with frozen final documents', () => {
    const g = fresh()
    const layout = { pos: { n1: { x: 0.1, y: 0.2 } }, lines: [] }
    g.setLey(layout)
    expect(last(g).actions[0]).toMatchObject({ type: 'ley', data: { layout } })
    g.setLey(structuredClone(layout))
    expect(steps(g)).toHaveLength(2)
    g.state.ward = 2
    g.state.research.push('r.trials')
    g.invalidate()
    const doc = triangle()
    expect(g.submitTrial('t.single', doc)).toBe(true)
    expect(last(g).actions[0]).toMatchObject({ type: 'trial', data: { id: 't.single', doc } })
    const count = steps(g).length
    expect(g.submitTrial('t.single', doc)).toBe(false)
    expect(steps(g)).toHaveLength(count)
  })
  it('keeps discoveries once, without a stream of drawing operations', () => {
    const g = fresh(), doc = addShape(triangle(), 'circle', { cx: 0, cy: 0, r: 0.6 }).doc
    const a = g.analyzeDoc(doc)
    g.notice(a)
    expect(last(g).actions[0].type).toBe('discovery')
    const count = steps(g).length
    g.notice(g.analyzeDoc(doc))
    expect(steps(g)).toHaveLength(count)
  })
  it('preserves all entries and mode through save export, import and slot summaries', () => {
    const g = fresh()
    g.state.res.mana = new Decimal('1e1000000')
    for (let i = 0; i < 500; i++) expect(g.buyUpgrade('u.ink')).toBe(true)
    expect(steps(g)).toHaveLength(501)
    const restored = importSave(exportSave(g.state))
    expect(restored.speedrun).toEqual(g.state.speedrun)
    const values = new Map([[saveSlotKey(2), serialize(restored)]])
    const slots = new SaveSlots({ getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v) }, removeItem: k => { values.delete(k) } })
    expect(slots.list()[1].speedrun).toEqual({ time: 0, steps: 501, completed: false })
  })
  it('compresses long histories without truncation and accepts the original plain representation', () => {
    const state = newState(1000, 'speedrun'), run = state.speedrun!
    for (let i = 1; i <= 10000; i++) run.steps.push({ seq: i + 1, at: i / 10, ward: 3, source: 'automation', actions: [{ type: 'upgrade', data: { id: 'u.ink', from: i - 1, to: i, cost: { mana: '1e30' } } }] })
    run.elapsed = 1000
    const compressed = serialize(state), plain = JSON.stringify(state)
    expect(compressed.length).toBeLessThan(plain.length / 3)
    expect(deserialize(compressed).speedrun).toEqual(run)
    expect(deserialize(plain).speedrun).toEqual(run)
    run.elapsed = 1001
    expect(deserialize(serialize(state)).speedrun!.elapsed).toBe(1001)
    const broken = JSON.parse(compressed)
    broken.speedrun.log = 'SWR1.invalid'
    expect(() => deserialize(JSON.stringify(broken))).toThrow()
  })
  it.each([
    { ...newSpeedrun(), elapsed: -1 },
    { ...newSpeedrun(), finishedAt: 2 },
    { ...newSpeedrun(), steps: [] },
    { ...newSpeedrun(), steps: [{ ...newSpeedrun().steps[0], seq: 2 }] },
    { ...newSpeedrun(), steps: [{ ...newSpeedrun().steps[0], at: 1 }] },
  ])('rejects invalid marked logs instead of turning on offline rewards', speedrun => {
    expect(() => deserialize(JSON.stringify({ ...newState(), speedrun }))).toThrow()
  })
  it('freezes the first real graduation time and continues logging later album changes', () => {
    const state = deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8'))
    state.speedrun = newSpeedrun()
    state.ward = 6; state.album = []
    state.life.sealTotal = new Decimal(1000)
    delete state.flags.ending
    for (const rule of R.rules.all()) state.rules[rule.id] = 'mastered'
    if (!state.research.includes('r.d.vesica')) state.research.push('r.d.vesica')
    state.researchLv['r.d.vesica'] = Math.max(2, state.researchLv['r.d.vesica'] ?? 0)
    const g = new Game(state)
    const child = g.createDesign('参照', graduationHex())
    const works = graduationSamples(Number(child.slice(1))).map(w => ({ ...w, did: g.createDesign(w.name, w.doc) }))
    g.tick(1, 321.5)
    g.state.res.insight = new Decimal('1e1000000'); g.state.res.aether = new Decimal('1e1000000')
    for (const w of works) expect(enshrine(g, w.did, w.slot)).toBe(true)
    expect(g.state.speedrun!.finishedAt).toBe(321.5)
    expect(last(g).actions[0].type).toBe('ending')
    expect(steps(g).flatMap(s => s.actions).filter(a => a.type === 'album')).toHaveLength(7)
    g.tick(2)
    unenshrine(g, g.state.album[0].id)
    expect(last(g).actions[0].type).toBe('album-remove')
    expect(g.state.speedrun!.elapsed).toBe(323.5)
    expect(g.state.speedrun!.finishedAt).toBe(321.5)
  })
})
