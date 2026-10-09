import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { BOUNDARY_STUDIES } from '../src/content/economy/boundary-research'
import { executeTestCode } from '../src/content/testing/cheats'
import { Game } from '../src/core/economy/game'
import { goalComplete } from '../src/core/economy/goals'
import { R } from '../src/core/registry'
import { SavePartsBuilder, joinSave } from '../src/core/save/parts'
import { cloneSaveState, deserialize, exportDesign, exportSave, importDesign, importSave, pack, serialize, unpack } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'

const INFINITY_STUDIES = ['r.infinity.input', 'r.infinity.transfer', 'r.infinity.limit', 'r.infinity.solutions']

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

describe('retired infinity prototype compatibility', () => {
  it('removes the four research items, construction rules, tools and commands from live registries', () => {
    for (const id of INFINITY_STUDIES) expect(R.research.has(id)).toBe(false)
    for (const id of ['core.family', 'st.response', 'st.family.continuation', 'st.family.limit', 'st.family.choices']) expect(R.rules.has(id)).toBe(false)
    for (const id of ['sequence', 'limit']) expect(R.primitives.has(id)).toBe(false)
    expect(R.constructs.has('advance')).toBe(false)
    for (const verb of ['sequence', 'limit', 'advance', 'input']) {
      expect(R.commands.all().some(c => c.verbs.includes(verb))).toBe(false)
    }
  })
  it('keeps the removed prototype cheat unrecognized', () => {
    const g = new Game(), before = serialize(g.state)
    expect(executeTestCode(g, 'thereisnospoon')).toBe(false)
    expect(serialize(g.state)).toBe(before)
  })

  it('preserves suspended unknown future goals outside the withdrawn route', () => {
    const g = graduate(), future = { kind: 'research' as const, id: 'r.future.example' }
    g.enqueueGoal(future)
    expect(new Game(deserialize(serialize(g.state))).state.automation.queue).toEqual([future])
    expect(goalComplete(g, future)).toBe(false)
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
    expect(g.precision()).toBe(g.hasResearch('r.boundary.precision') ? 0 : g.stats.get('precision'))
    for (const id of BOUNDARY_STUDIES) expect(g.hasResearch(id)).toBe(original.research.includes(id))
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

  it.each(['sequence', 'limit'])('loads withdrawn %s containers as finite references across saves, histories, albums, drafts and shares', prim => {
    const g = graduate()
    const childDoc = addShape(emptyDoc(), 'circle', { cx: -.1, cy: .2, r: .3 }).doc
    const withOutput = addShape(childDoc, 'circle', { cx: .25, cy: -.15, r: .12 }).doc
    const child = g.createDesign('旧联动子阵', withOutput)
    const root = g.createDesign('旧容器', addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: .1, cy: -.2, r: .7, rot: .3 }).doc)
    g.addNode('sigil', 11, 22, root)
    const childShapes = g.state.designs[child].doc.shapes
    childShapes[0].p.inputCenter = 1; childShapes[0].p.inputRadius = 1
    childShapes[1].p.familyOutput = 1
    childShapes[1].bind = { construct: 'advance', source: childShapes[0].id, args: { mapper: 1 } }
    const rootDoc = g.state.designs[root].doc
    rootDoc.shapes[0].prim = prim
    Object.assign(rootDoc.shapes[0].p, { seed: 1, anchor: 2, all: 1 })
    g.state.designs[root].history.push({ rev: 0, at: 1, doc: structuredClone(rootDoc) })
    g.state.studioDraft = { designId: root, name: '旧草稿', doc: structuredClone(rootDoc) }
    g.state.album.push({ id: 'old-test', did: root, name: '旧测试作品', doc: structuredClone(rootDoc), P: 1, sig: ['fire'], named: [], at: 1 })
    g.state.research = [...INFINITY_STUDIES]
    Object.assign(g.state.flags, { 'infinity.rank': 2, 'infinity.container': Number(root.slice(1)), 'infinity.feedback': 1,
      'tool.prim.sequence': 1, 'tool.prim.limit': 1, 'tool.construct.advance': 1, 'tool.prim.pent': 1, 'tool.construct.inscribe': 1 })
    g.state.life.precisionBest = 0
    g.state.pin = INFINITY_STUDIES[3]; g.state.automation.target = INFINITY_STUDIES[2]
    g.state.automation.queue = [{ kind: 'research', id: INFINITY_STUDIES[1] }]
    const original = JSON.parse(serialize(g.state)), direct = new Game(cloneSaveState(g.state)), loaded = new Game(deserialize(JSON.stringify(original)))
    for (const game of [direct, loaded]) {
      const doc = game.state.designs[root].doc
      expect(doc.shapes[0].prim).toBe('sub')
      expect(doc.shapes[0].p).toEqual({ did: Number(child.slice(1)), cx: .1, cy: -.2, r: .7, rot: .3 })
      expect(game.state.designs[root].history[0].doc.shapes[0].prim).toBe('sub')
      expect(game.state.album[0].doc.shapes[0].prim).toBe('sub')
      expect(game.state.studioDraft!.doc.shapes[0].prim).toBe('sub')
      expect(game.state.designs[child].doc.shapes[1].bind).toBeUndefined()
      expect(game.state.designs[child].doc.shapes[1].p).toEqual({ cx: .25, cy: -.15, r: .12 })
      expect(Object.keys(game.state.flags).some(id => id.startsWith('infinity.'))).toBe(false)
      expect(game.state.research).toEqual([])
      expect(game.state.researchHistory).toEqual(expect.arrayContaining(INFINITY_STUDIES))
      expect(game.state.pin).toBeUndefined()
      expect(game.state.automation.target).toBe('')
      expect(game.state.automation.queue).toEqual([])
      expect(game.isUnlocked('prim', 'pent')).toBe(true)
      expect(game.isUnlocked('construct', 'inscribe')).toBe(true)
      expect(game.isUnlocked('prim', prim)).toBe(false)
      expect(game.isUnlocked('construct', 'advance')).toBe(false)
      expect(game.precision()).toBeGreaterThan(0)
      expect(game.state.blueprint).toEqual(original.blueprint)
      for (const [currency, amount] of Object.entries(original.res)) expect(game.state.res[currency].eq(amount as string)).toBe(true)
      const restored = new Game(importSave(exportSave(game.state)))
      expect(restored.state.designs).toEqual(game.state.designs)
      const parts = { ...new SavePartsBuilder().capture(game.state), seq: 1 }
      expect(deserialize(joinSave(parts)!).designs).toEqual(game.state.designs)
    }
    const bundle = importDesignPackage(pack('SWDP1.', JSON.stringify({ version: 1, name: '旧测试套组', kind: 'design', roots: [2], designs: [
      { id: 1, name: '旧子阵', doc: original.designs[child].doc },
      { id: 2, name: '旧容器', doc: { ...original.designs[root].doc,
        shapes: original.designs[root].doc.shapes.map((s: { p: Record<string, number> }) => ({ ...s, p: { ...s.p, did: 1 } })) } },
    ] })))
    expect(bundle.designs[1].doc.shapes[0].prim).toBe('sub')
    expect(bundle.designs[1].doc.shapes[0].p.did).toBe(1)
    expect(bundle.designs[0].doc.shapes[1].bind).toBeUndefined()
    const receiver = new Game(), imported = receiver.importDesignBundle(bundle)
    expect(imported.count).toBe(2)
    const importedChild = Object.values(receiver.state.designs).find(d => d.name === '旧子阵')!
    expect(receiver.state.designs[imported.roots[0]].doc.shapes[0].p.did).toBe(Number(importedChild.id.slice(1)))
    const legacyShare = importDesign(exportDesign('旧单阵', original.designs[root].doc))
    expect(legacyShare.doc.shapes[0].prim).toBe('sub')
    expect(legacyShare.doc.shapes[0].p.did).toBe(Number(child.slice(1)))
  })
})
