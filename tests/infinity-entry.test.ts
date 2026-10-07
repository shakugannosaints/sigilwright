import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'
import { BOUNDARY_STUDIES, acknowledgeN0, savedInfinityProgram } from '../src/core/infinity/entry'
import { infinityAnalysis } from '../src/core/infinity/analysis'
import { executeTestCode } from '../src/content/testing/cheats'

function graduate() {
  const g = new Game()
  g.state.ward = 6; g.state.flags.ending = 1
  g.state.research = R.research.all().filter(r => !r.id.startsWith('r.boundary.')).map(r => r.id)
  for (const r of R.research.all()) if ((r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  return g
}
function study(g: Game) {
  for (const id of BOUNDARY_STUDIES) {
    for (const [resource, bill] of Object.entries(g.researchCost(id))) g.state.res[resource] = bill
    expect(g.research(id)).toBe(true)
  }
}
const local = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const ref = (doc: SigilDoc, id: string, patch: Record<string, number> = {}) => addShape(doc, 'sub', {
  did: Number(id.slice(1)), cx: 0, cy: 0, r: .3, rot: 0, ...patch,
}).doc

describe('graduation, native research and saved-array breakthrough', () => {
  it('shows the whole boundary series only after graduation, with normal prices and prerequisites', () => {
    const fresh = new Game()
    expect(BOUNDARY_STUDIES.every(id => !fresh.researchVisible(id) && !fresh.researchReady(id))).toBe(true)
    const g = graduate()
    expect(BOUNDARY_STUDIES.every(id => g.researchVisible(id))).toBe(true)
    expect(g.researchReady(BOUNDARY_STUDIES[0])).toBe(true)
    expect(g.researchReady(BOUNDARY_STUDIES[1])).toBe(false)
    expect(g.research(BOUNDARY_STUDIES[0])).toBe(false)
    const beforeDepth = g.economicSubDepth()
    study(g)
    expect(g.precision()).toBe(0)
    expect(g.stats.get('precision')).toBe(0)
    // Structural infinity must not turn ordinary production into deeper unfolding.
    expect(g.economicSubDepth()).toBe(beforeDepth)
    expect(g.state.infinity).toBeUndefined()
    expect(Object.values(g.state.res).every(n => n.eq(0))).toBe(true)
  })
  it('leaves the original precision floor intact until boundary research is paid', () => {
    const g = graduate(), before = g.precision(), id = BOUNDARY_STUDIES[0]
    for (const [resource, bill] of Object.entries(g.researchCost(id))) g.state.res[resource] = bill
    expect(g.research(id)).toBe(true)
    expect(g.precision()).toBeCloseTo(before / 10)
  })
  it('waits for an explicit save after research, not a draft, research purchase, tick or reload', () => {
    const g = graduate(), id = g.createDesign('旧回环', local()), doc = ref(local(), id)
    g.saveDesign(id, doc)
    expect(g.state.infinity).toBeUndefined()
    study(g)
    expect(g.analyzeDoc(doc, id).kind).toBe('generator')
    g.tick(.1)
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.state.infinity).toBeUndefined()
    loaded.saveDesign(id, doc)
    expect(loaded.state.infinity?.sourceDesign).toBe(id)
    expect(loaded.state.infinity?.n0RitePending).toBe(true)
  })
  it('captures the actual saved frame, resets production once, and replays only the pending ceremony after reload', () => {
    const g = graduate(); study(g)
    const id = g.createDesign('自己画的回环', local()), doc = ref(local(), id, { cx: -.25, cy: .1, rot: .23, r: .35 })
    g.state.res.mana = new Decimal('1e100')
    g.addNode('sigil', 1, 2, id)
    const research = [...g.state.research], draft = JSON.stringify(doc)
    g.saveDesign(id, doc)
    const s = g.state.infinity!
    expect(s.sourceDesign).toBe(id)
    expect(s.active.root).toBe(id)
    expect(s.active.name).toBe('自己画的回环')
    expect(s.active.modules[0].portals[0].x).toBe(-.25)
    expect(s.active.modules[0].portals[0].y).toBe(-.1)
    expect(s.active.modules[0].drawing?.[0].prim).toBe('tri')
    expect(infinityAnalysis(s.active, []).sustained).toBe(true)
    expect(g.state.research).toEqual(research)
    expect(JSON.stringify(g.state.designs[id].doc)).toBe(draft)
    expect(g.state.blueprint.nodes).toHaveLength(1)
    expect(g.state.res.mana.eq(0)).toBe(true)
    const loaded = new Game(importSave(exportSave(g.state))), restored = loaded.state.infinity!
    expect(restored).toEqual(s)
    loaded.tick(2)
    expect(restored.ink.eq(25)).toBe(true)
    acknowledgeN0(loaded)
    loaded.tick(2)
    expect(restored.ink.gt(25)).toBe(true)
    loaded.state.res.mana = new Decimal(123)
    loaded.saveDesign(id, doc)
    expect(loaded.state.res.mana.eq(123)).toBe(true)
    expect(loaded.state.infinity).toBe(restored)
    expect(restored.n0RitePending).toBeUndefined()
  })
  it.each(['finite', 'missing', 'outside', 'guide', 'empty', 'attenuated', 'amplifier'])('rejects %s references', mode => {
    const g = graduate(); study(g)
    const id = g.createDesign('检查', local())
    let doc = ref(mode === 'empty' ? emptyDoc() : local(), id)
    if (mode === 'finite') { const leaf = g.createDesign('末端', local()); doc = ref(local(), leaf) }
    if (mode === 'missing') doc.shapes.at(-1)!.p.did = 99999
    if (mode === 'outside') doc.shapes.at(-1)!.p.cx = .9
    if (mode === 'guide') doc.shapes.at(-1)!.guide = true
    if (mode === 'attenuated') doc.shapes.at(-1)!.p.r = .01
    if (mode === 'amplifier') doc = addShape(ref(emptyDoc(), id), 'circle', { cx: 0, cy: 0, r: .5 }).doc
    g.saveDesign(id, doc)
    expect(g.state.infinity).toBeUndefined()
  })
  it('accepts a genuine two-design return path without requiring a one-design preset', () => {
    const g = graduate(); study(g)
    const a = g.createDesign('A', local()), b = g.createDesign('B', local())
    g.saveDesign(a, ref(local(), b))
    expect(g.state.infinity).toBeUndefined()
    g.saveDesign(b, ref(local(), a))
    expect(g.state.infinity?.active.modules).toHaveLength(2)
    expect(g.state.infinity?.active.root).toBe(b)
  })
  it('existing completion cheats grant the prerequisites and still require a saved real construction', () => {
    const g = new Game()
    expect(executeTestCode(g, 'whosyourdaddy')).toBe(true)
    expect(BOUNDARY_STUDIES.every(id => g.hasResearch(id))).toBe(true)
    expect(g.state.infinity).toBeUndefined()
    const id = g.createDesign('测试回环', local())
    g.saveDesign(id, ref(local(), id))
    expect(g.state.infinity?.sourceDesign).toBe(id)
  })
  it('a certificate query inspects only saved revisions', () => {
    const g = graduate(); study(g)
    const id = g.createDesign('有限阵', local())
    expect(savedInfinityProgram(g, id)).toBeUndefined()
    g.analyzeDoc(ref(local(), id), id)
    expect(savedInfinityProgram(g, id)).toBeUndefined()
  })
})
