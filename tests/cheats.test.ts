import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game, designP } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { deserialize, serialize } from '../src/core/save/save'
import { runCommand, suggest } from '../src/core/commands/parse'
import { executeTestCode } from '../src/content/testing/cheats'
import * as albumPresets from '../src/content/testing/albumPresets'
import * as productionPresets from '../src/content/testing/productionPresets'
import { albumMethodShare, albumSignature, albumThreshold, endingReached, GRADUATION_TASKS } from '../src/content/economy/chapter6'
import { BAL } from '../src/content/economy/balance'
import { newSpeedrun } from '../src/core/economy/speedrun'
import { LibrarySummaries } from '../src/ui/blueprint/librarySummaries'

const run = (g: Game, code: string) => runCommand(code, {
  doc: emptyDoc(), selection: [], unlocked: (k, id) => g.isUnlocked(k, id), num: Number,
  runTestCode: input => executeTestCode(g, input),
})

describe('hidden console test inputs', () => {
  it.each([false, true])('pauses unused works while retaining deployed reference dependencies, existing blueprint=%s', existing => {
    const g = new Game()
    const leaf = g.createDesign('leaf', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
    const middle = g.createDesign('middle', addShape(emptyDoc(), 'sub', { did: Number(leaf.slice(1)), cx: 0, cy: 0, r: .5, rot: 0 }).doc)
    const root = g.createDesign('root', addShape(emptyDoc(), 'sub', { did: Number(middle.slice(1)), cx: 0, cy: 0, r: .5, rot: 0 }).doc)
    if (existing) g.state.blueprint.nodes.push({ id: 'placed', type: 'sigil', design: root, x: 0, y: 0 })
    expect(executeTestCode(g, 'whosyourdaddy')).toBe(true)
    const used = new Set(g.state.blueprint.nodes.flatMap(n => n.design ? [n.design] : [])), pending = [...used]
    for (const id of pending) for (const s of g.state.designs[id].doc.shapes) if (s.prim === 'sub') {
      const child = `d${s.p.did}`
      if (!used.has(child)) { used.add(child); pending.push(child) }
    }
    expect(used.size).toBeGreaterThan(0)
    expect(g.state.designs[leaf].unresolved).toBe(existing ? undefined : true)
    expect(g.state.designs[middle].unresolved).toBe(existing ? undefined : true)
    expect(g.state.designs[root].unresolved).toBe(existing ? undefined : true)
    const restored = new Game(deserialize(serialize(g.state)))
    for (const d of Object.values(g.state.designs)) {
      expect(d.unresolved, d.name).toBe(used.has(d.id) ? undefined : true)
      expect(restored.designReady(d.id), d.name).toBe(used.has(d.id))
    }
    const requests = new LibrarySummaries().pending(g)
    expect(requests.every(r => used.has(r.id))).toBe(true)
    expect(requests.length).toBe(used.size)
    if (existing) expect(g.productionShape(root)!.economy!.total.gt(0)).toBe(true)
    else {
      for (const id of new Set(g.state.blueprint.nodes.flatMap(n => n.design ? [n.design] : []))) {
        const prepared = g.peekProductionShape(id)
        expect(prepared, g.state.designs[id].name).toBeDefined()
        expect(g.productionShape(id)).toBe(prepared)
      }
      expect(g.rate('mana').gt(0)).toBe(true)
    }
  })
  it('never lists test inputs in the registry or autocomplete, and requires an exact input', () => {
    for (const code of ['fkxqsvivo50', 'iseedeadpeople', 'blacksheepwall', 'whosyourdaddy']) {
      expect(suggest(code.slice(0, 4))).toEqual([])
      expect(R.commands.all().some(c => c.verbs.includes(code))).toBe(false)
      const g = new Game(), before = serialize(g.state)
      expect(run(g, code + ' extra').ok).toBe(false)
      expect(serialize(g.state)).toBe(before)
    }
  })
  it('advances exactly 50 minutes with the same settlement as normal offline simulation', () => {
    const g = new Game()
    const id = g.createDesign('test', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.8, rot: Math.PI / 2 }).doc)
    const node = g.addNode('sigil', 0, 0, id)!
    expect(g.connect(node, 'fire', 'n1', 'in')).toBeTruthy()
    const expected = new Game(deserialize(serialize(g.state)))
    expected.simulate(3000)
    expect(run(g, ' FKXQSVIVO50 ').ok).toBe(true)
    expect(g.state.life.playTime).toBe(3000)
    expect(g.state.run.time).toBe(expected.state.run.time)
    for (const id of Object.keys(expected.state.res)) expect(g.state.res[id].eq(expected.state.res[id])).toBe(true)
    expect(g.state.res.mana.gt(0)).toBe(true)
  })
  it('reports the time-advance restriction in speedrun mode without changing the save or its log', () => {
    const g = new Game()
    g.state.speedrun = newSpeedrun()
    const before = serialize(g.state), result = run(g, 'fkxqsvivo50')
    expect(result.ok).toBe(false)
    expect(result.message?.key).toBe('cmd.msg.normalModeOnly')
    expect(serialize(g.state)).toBe(before)
  })
  it('discovers every figure, ley configuration, exploration rule and technique only once', () => {
    const g = new Game(), blueprint = JSON.stringify(g.state.blueprint)
    expect(run(g, 'iseedeadpeople').ok).toBe(true)
    expect(R.named.all().every(n => g.state.named[n.id])).toBe(true)
    expect(R.leyNamed.all().every(n => g.state.flags[`ley.${n.id}`])).toBe(true)
    expect(R.rules.all().filter(r => r.discovery === 'explore').every(r => g.state.rules[r.id] === 'mastered')).toBe(true)
    expect(R.techniques.all().every(t => g.hasTechnique(t.id))).toBe(true)
    expect(g.state.ward).toBe(1)
    expect(g.state.research).toEqual([])
    expect(JSON.stringify(g.state.blueprint)).toBe(blueprint)
    const upgrades = { ...g.state.upgrades }, res = { ...g.state.res }
    run(g, 'iseedeadpeople')
    expect(g.state.upgrades).toEqual(upgrades)
    for (const id of Object.keys(res)) expect(g.state.res[id].eq(res[id])).toBe(true)
  })
  it('finishes pre-ink research including deepening and boundary studies without charging or advancing chapters', () => {
    const g = new Game(), blueprint = JSON.stringify(g.state.blueprint)
    run(g, 'blacksheepwall')
    expect(R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink').every(r => g.researchMaxed(r.id))).toBe(true)
    expect(R.research.all().filter(r => r.disabled || r.retired && !r.id.startsWith('r.coating.') || r.branch === 'ink').every(r => !g.hasResearch(r.id))).toBe(true)
    expect(g.state.inkWorld).toBeUndefined()
    expect(R.rules.all().filter(r => r.discovery === 'research' && !R.research.get(r.research ?? '')?.retired && R.research.get(r.research ?? '')?.branch !== 'ink').every(r => g.state.rules[r.id] === 'mastered')).toBe(true)
    expect(R.rules.all().filter(r => R.research.get(r.research ?? '')?.branch === 'ink').every(r => g.state.rules[r.id] !== 'mastered')).toBe(true)
    expect(g.state.ward).toBe(1)
    expect(g.state.named).toEqual({})
    expect(JSON.stringify(g.state.blueprint)).toBe(blueprint)
    expect(Object.values(g.state.res).every(v => v.eq(0))).toBe(true)
    expect(g.state.designOrder).toEqual([])
  })
  it.each([false, true])('keeps the live save intact if preset validation fails, speedrun=%s', speedrun => {
    const g = new Game()
    if (speedrun) g.state.speedrun = newSpeedrun()
    const before = serialize(g.state)
    const preset = vi.spyOn(albumPresets, 'fillTestAlbum').mockImplementationOnce(() => { throw new Error('invalid preset') })
    try {
      expect(run(g, 'whosyourdaddy').ok).toBe(false)
      expect(serialize(g.state)).toBe(before)
    } finally { preset.mockRestore() }
  })
  it.each([false, true])('keeps the live save intact if production preset installation fails, speedrun=%s', speedrun => {
    const g = new Game()
    if (speedrun) g.state.speedrun = newSpeedrun()
    const before = serialize(g.state)
    const preset = vi.spyOn(productionPresets, 'fillGraduationProduction').mockImplementationOnce(() => { throw new Error('invalid production') })
    try {
      expect(run(g, 'whosyourdaddy').ok).toBe(false)
      expect(serialize(g.state)).toBe(before)
    } finally { preset.mockRestore() }
  })
  it.each([0, 1e30])('completes a genuine preset album with trial record %s, retaining the blueprint and library', record => {
    const g = new Game()
    g.state.trials['t.nest'] = record
    g.invalidate()
    const did = g.createDesign('existing', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.7, rot: 0.2 }).doc)
    const node = g.addNode('sigil', 17, 29, did)!
    expect(g.connect(node, 'fire', 'n1', 'in')).toBeTruthy()
    const blueprint = JSON.stringify(g.state.blueprint), oldDoc = JSON.stringify(g.state.designs[did].doc)
    let endings = 0
    g.bus.on('ending', () => endings++)
    expect(run(g, 'whosyourdaddy').ok).toBe(true)
    expect(g.state.flags.ending).toBe(1)
    expect(g.state.trials['t.nest']).toBe(record)
    expect(endingReached(g.state.album)).toBe(true)
    expect(JSON.stringify(g.state.blueprint)).toBe(blueprint)
    expect(JSON.stringify(g.state.designs[did].doc)).toBe(oldDoc)
    expect(R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink').every(r => g.researchMaxed(r.id))).toBe(true)
    expect(R.research.all().filter(r => r.disabled || r.retired && !r.id.startsWith('r.coating.') || r.branch === 'ink').every(r => !g.hasResearch(r.id))).toBe(true)
    expect(g.state.upgrades['a.depth'] ?? 0).toBe(0)
    expect(g.state.upgrades['rw.depth'] ?? 0).toBe(0)
    expect(R.research.all().filter(r => r.retired && !r.id.startsWith('r.coating.')).every(r => !g.state.researchHistory.includes(r.id) && g.state.researchLv[r.id] === undefined)).toBe(true)
    expect(g.state.inkWorld).toBeUndefined()
    expect(R.stars.all().every(s => g.state.stars.includes(s.id))).toBe(true)
    expect(R.primitives.all().every(p => g.isUnlocked('prim', p.id))).toBe(true)
    expect(R.constructs.all().every(c => g.isUnlocked('construct', c.id))).toBe(true)
    expect(R.nodes.all().filter(n => !n.id.startsWith('ink-')).every(n => g.isUnlocked('node', n.id))).toBe(true)
    expect(R.nodes.all().filter(n => n.id.startsWith('ink-')).every(n => !g.isUnlocked('node', n.id))).toBe(true)
    expect(R.trials.all().filter(t => t.requiresFlag !== 'ink.0').every(t => g.trialOpen(t.id))).toBe(true)
    expect(R.trials.all().filter(t => t.requiresFlag === 'ink.0').every(t => !g.trialOpen(t.id))).toBe(true)
    for (const [i, entry] of g.state.album.entries()) {
      const a = g.analyzeDoc(entry.doc, entry.did)
      expect(albumSignature(a)).toEqual(entry.sig)
      // Album scores are receipts at collection time. Completing later works
      // unlocks more capacity, so the same drawing may now score higher.
      expect(designP(a)).toBeGreaterThanOrEqual(entry.P)
      expect(entry.named).toEqual(a.named.filter(n => !R.named.get(n.id)?.minor).map(n => n.id))
      expect(entry.slot).toBe(i)
      expect(entry.P).toBeGreaterThanOrEqual(albumThreshold(i))
      expect(albumMethodShare(a, GRADUATION_TASKS[i].rules)).toBeGreaterThanOrEqual(BAL.ch6.album.methodShare)
      expect(entry.methodShare).toBeCloseTo(albumMethodShare(a, GRADUATION_TASKS[i].rules))
    }
    const restored = new Game(deserialize(serialize(g.state)))
    expect(endingReached(restored.state.album)).toBe(true)
    expect(JSON.stringify(restored.state.blueprint)).toBe(blueprint)
    const count = g.state.designOrder.length
    run(g, 'whosyourdaddy')
    expect(g.state.designOrder).toHaveLength(count)
    expect(endings).toBe(1)
  })
  it.each(['blacksheepwall', 'whosyourdaddy'])('%s retains historical paid research and depth without granting more legacy levels', code => {
    const g = new Game()
    g.state.research.push('r.course.2.1', 'r.album.0.1', 'r.sub.depth6')
    g.state.researchHistory.push(...g.state.research)
    g.state.researchLv['r.course.2.1'] = 3
    g.state.researchLv['r.album.0.1'] = 2
    g.state.upgrades['a.depth'] = 2
    g.state.upgrades['rw.depth'] = 1
    g.invalidate()
    expect(executeTestCode(g, code)).toBe(true)
    const restored = new Game(deserialize(serialize(g.state)))
    for (const state of [g.state, restored.state]) {
      expect(state.research.filter(id => R.research.get(id)?.retired && !id.startsWith('r.coating.')).sort()).toEqual(['r.album.0.1', 'r.course.2.1', 'r.sub.depth6'])
      expect(state.researchLv['r.course.2.1']).toBe(3)
      expect(state.researchLv['r.album.0.1']).toBe(2)
      expect(state.upgrades['a.depth']).toBe(2)
      expect(state.upgrades['rw.depth']).toBe(1)
    }
  })
})
