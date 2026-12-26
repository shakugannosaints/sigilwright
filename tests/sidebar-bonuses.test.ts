import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { R } from '../src/core/registry'
import { Game, designP } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilAnalysis } from '../src/core/sigil/types'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'
import { fmt, fmtMul, fmtPct, fmtQuality } from '../src/core/math/format'
import Decimal from 'break_eternity.js'
import { amplifierCapacity } from '../src/content/economy/nodes'
import { t } from '../src/i18n'

// SSR reads Zustand's initial snapshot; these scenarios must render the current editor selection.
vi.mock('../src/ui/studio/studioStore', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/studio/studioStore')>()
  return { ...actual, useStudio: Object.assign((selector: (s: ReturnType<typeof actual.useStudio.getState>) => unknown) => selector(actual.useStudio.getState()), actual.useStudio) }
})

// Match client subscriptions during SSR, including changes made through persisted settings.
vi.mock('../src/ui/store', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/store')>()
  return { ...actual, useUI: Object.assign((selector: (s: ReturnType<typeof actual.useUI.getState>) => unknown) => selector(actual.useUI.getState()), actual.useUI) }
})

let runtime: typeof import('../src/ui/runtime')
let studio: typeof import('../src/ui/studio/studioStore')
let ui: typeof import('../src/ui/store')
let GlobalBonuses: typeof import('../src/ui/studio/GlobalBonuses')['GlobalBonuses']
let InstanceBonuses: typeof import('../src/ui/studio/GlobalBonuses')['InstanceBonuses']
let AnalysisPanel: typeof import('../src/ui/studio/AnalysisPanel')['AnalysisPanel']
let ReactFlowProvider: typeof import('@xyflow/react')['ReactFlowProvider']
let SigilNode: typeof import('../src/ui/blueprint/nodes')['SigilNode']
beforeAll(async () => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v) }, removeItem: (k: string) => { values.delete(k) } })
  runtime = await import('../src/ui/runtime')
  studio = await import('../src/ui/studio/studioStore')
  ui = await import('../src/ui/store')
  ;({ GlobalBonuses, InstanceBonuses } = await import('../src/ui/studio/GlobalBonuses'))
  ;({ AnalysisPanel } = await import('../src/ui/studio/AnalysisPanel'))
  ;({ ReactFlowProvider } = await import('@xyflow/react'))
  ;({ SigilNode } = await import('../src/ui/blueprint/nodes'))
})
beforeEach(() => {
  const g = new Game()
  g.state.ward = 5
  for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
  runtime.replaceGame(g)
  studio.useStudio.getState().set({ trial: undefined, designId: undefined })
  ui.useUI.getState().setSettings({ numberFormat: 'scientific' })
})
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc
const global = (a: SigilAnalysis) => renderToStaticMarkup(createElement(GlobalBonuses, { analysis: a, pending: false }))
const local = (a: SigilAnalysis) => renderToStaticMarkup(createElement(AnalysisPanel, { analysis: a }))
const instances = () => renderToStaticMarkup(createElement(InstanceBonuses))

describe('editor contribution coverage', () => {
  it('shows parsing limits, retained precision and all owned modifier sources', () => {
    const g = runtime.game
    g.state.research = ['r.symcap', 'r.symcap2', 'r.ins', 'r.ins2']
    g.state.upgrades = { 'u.capacity': 3, 'rw.fine': 1, 'a.depth': 2 }
    g.state.stars = ['s.twelve']
    g.state.life.precisionBest = 0.035
    g.invalidate()
    const a = g.analyzeDoc(triangle()), html = global(a)
    for (const id of ['capacity', 'symCap', 'junctionCap', 'sub.depth', 'slots', 'ins.slots', 'ins.cap']) {
      const def = R.stats.must(id)
      expect(html).toContain(t(def.nameKey!))
    }
    for (const id of ['u.capacity', 'rw.fine', 'a.depth']) expect(html.replace(/<[^>]+>/g, '')).toContain(t(R.upgrades.must(id).nameKey))
    // Inline term controls split the markup while preserving the visible explanation.
    expect(html.replace(/<[^>]+>/g, '')).toContain(t('studio.bonuses.precisionBest', { v: fmtPct(0.035) }))
    expect(html).toContain(fmtPct(g.ctx().precision))
    expect(html).toContain(t(R.stars.must('s.twelve').nameKey))
  })
  it('includes future stars which change parsing rather than economic output', () => {
    const html = global(runtime.game.analyzeDoc(triangle()))
    for (const id of ['s.twelve', 's3.depth', 's3.sym']) expect(html).toContain(t(R.stars.must(id).nameKey))
  })
  it('shows the real logarithmic resonance and its geometric base', () => {
    const g = runtime.game
    g.state.stars = ['s.k1', 's.k2']
    g.invalidate()
    const a = g.analyzeDoc(triangle()), html = global(a)
    const boost = 1 + Math.max(0, g.stats.get('k') - 1) * Math.log2(1 + a.geometricFour / 10)
    expect(html).toContain(t('studio.bonuses.resonance'))
    expect(html).toContain(fmtMul(boost))
    expect(html).toContain(t('studio.bonuses.resonanceBase'))
  })
  it('uses geometry quality for an inscribed generator and nonzero amplifier quality', () => {
    const g = runtime.game
    g.state.research.push('r.ins', 'r.ins2', 'r.ins3', 'r.ins4')
    g.invalidate()
    const a = g.analyzeDoc({ ...triangle(), ins: { text: 'ABCABCABC' } })
    expect(a.ins).toBeDefined()
    expect(a.total).toBeGreaterThan(designP(a))
    const html = local(a)
    expect(html).toMatch(new RegExp(t('studio.sub.qualityTitle') + '[\\s\\S]*?class="mono">P ' + fmtQuality(designP(a)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    const amp = g.analyzeDoc(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.6 }).doc)
    expect(amp.total).toBe(0)
    expect(designP(amp)).toBeGreaterThan(0)
    expect(local(amp)).toContain(t('studio.geometry.ampBreakdown'))
    expect(local(amp)).toMatch(new RegExp(t('studio.sub.qualityTitle') + '[\\s\\S]*?class="mono">P ' + fmtQuality(designP(amp)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  })
  it('carries actual core and amplifier factors through the worker, matching settled outputs', () => {
    const state = newState(); state.ward = 4
    state.research.push('r.ins')
    for (const rule of R.rules.all()) state.rules[rule.id] = 'mastered'
    const doc = addShape(triangle(), 'circle', { cx: 0, cy: 0, r: 0.6 }).doc
    const engine = new PreviewEngine()
    const a = unpackPreview(structuredClone(engine.compute({ id: 1, snapshot: serialize(state), doc, namedFound: [] })))
    const expected = new Game(state).analyzeDoc(doc)
    expect(a.factors).toEqual(expected.factors)
    const coreTotal = a.cores.reduce((n, c) => n + c.value * (c.core.kind === 'sub' ? 1 : a.factors!.global) * a.eta, 0)
    expect(coreTotal).toBeCloseTo(a.total)
    expect(local(a)).toContain(t('studio.geometry.coreBreakdown'))
  })
  it('shows saved per-instance ley bonuses and slot eligibility without applying them to drafts', () => {
    const g = runtime.game
    g.state.research.push('r.ley')
    g.state.upgrades['u.slots'] = 2
    g.invalidate()
    const did = g.createDesign('炎', triangle())
    const node = g.addNode('sigil', 0, 0, did)!
    const other = g.addNode('sigil', 100, 0, did)!
    const support = g.addNode('sigil', 200, 0, did)!
    g.state.upgrades['u.slots'] = 0
    g.invalidate()
    g.setLey({ pos: { [node]: { x: -0.5, y: 0 }, [other]: { x: 0, y: 0 }, [support]: { x: 0.5, y: 0 } }, lines: [{ id: 'ley1', a: { x: -0.5, y: 0 }, b: { x: 0.5, y: 0 } }] })
    studio.useStudio.getState().set({ designId: did })
    const html = instances()
    // Three distinct points provide one support; equal gaps add no ratio bonus.
    const expected = 1 + 3 * (Math.sqrt(1 + 4 * (Math.sqrt(1 + .4 * 14 / 9 / 2) - 1)) - 1)
    expect(g.nodeEnv(g.state.blueprint.nodes.find(n => n.id === node)!).ley).toBeCloseTo(expected, 12)
    expect(html).toContain(fmtMul(expected))
    expect(html).toContain(t('studio.bonuses.instance.active'))
    expect(html).toContain(t('studio.bonuses.instance.inactive'))
    expect(html).toContain(t('ley.rule.line'))
    expect(html).toContain(t('ley.occupancy'))
    expect(g.ley().byFamily['ley.line'][node]).toBeCloseTo(expected - 1, 12)
    studio.useStudio.getState().set({ designId: undefined })
    expect(instances()).toBe('')
  })
  it('matches the actual amplifier lens multiplier and throughput in the editor and blueprint', () => {
    const g = runtime.game
    g.state.research.push('r.ley', 'r.amplifier')
    g.state.upgrades['rw.lens'] = 1
    g.state.upgrades['u.slots'] = 2
    g.invalidate()
    const did = g.createDesign('增幅', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.6 }).doc)
    const node = g.addNode('sigil', 0, 0, did)!, second = g.addNode('sigil', 100, 0, did)!
    const support = g.addNode('sigil', 200, 0, did)!
    g.setLey({ pos: { [node]: { x: -0.5, y: 0 }, [second]: { x: 0, y: 0 }, [support]: { x: 0.5, y: 0 } }, lines: [{ id: 'ley1', a: { x: -0.5, y: 0 }, b: { x: 0.5, y: 0 } }] })
    studio.useStudio.getState().set({ designId: did })
    const env = g.nodeEnv(g.state.blueprint.nodes.find(n => n.id === node)!)
    expect(instances()).toContain(fmtMul(env.analysis!.m))
    expect(instances()).toContain(t('studio.bonuses.leyLens'))
    expect(env.analysis!.m).toBeCloseTo(g.analysisFor(did)!.m * g.ley().mul[node])
    const capacity = amplifierCapacity(env)
    expect(capacity.div(g.stats.getD('ampT.mul').mul(env.analysis!.T)).toNumber()).toBeCloseTo(g.stats.getD('output.mul').toNumber())
    expect(instances()).toContain(`${fmt(capacity)}/s`)
    expect(local(g.analysisFor(did)!)).toContain(`T ${fmt(capacity, ui.useUI.getState().settings.numberFormat, true)}/s`)
    void g.flow // Prepare a completed calculation before the cache-only render.
    const blueprint = () => renderToStaticMarkup(createElement(ReactFlowProvider, null,
      createElement(SigilNode, { id: node, type: 'sigil', data: { nodeId: node }, selected: false,
        dragging: false, draggable: true, selectable: true, deletable: true, isConnectable: true,
        zIndex: 0, positionAbsoluteX: 0, positionAbsoluteY: 0 })))
    expect(blueprint()).toContain(fmtMul(env.analysis!.m))
    expect(blueprint()).not.toContain(fmtMul(g.analysisFor(did)!.m))
    g.state.upgrades['rw.lens'] = 0
    g.invalidate()
    expect(blueprint()).toContain(t('analysis.updating'))
    void g.flow
    expect(blueprint()).toContain(fmtMul(g.analysisFor(did)!.m))
    expect(blueprint()).not.toContain(fmtMul(env.analysis!.m))
  })
  it.each(['scientific', 'standard', 'chinese'] as const)('renders the blueprint capacity and saturated gauge in %s despite a huge element scale', numberFormat => {
    const g = runtime.game
    ui.useUI.getState().setSettings({ numberFormat })
    expect(JSON.parse(localStorage.getItem('sigilwright.settings.v1')!).numberFormat).toBe(numberFormat)
    g.state.research.push('r.amplifier')
    g.state.upgrades['u.slots'] = 1
    g.invalidate()
    const getD = g.stats.getD.bind(g.stats)
    g.stats.getD = id => id === 'fire.mul' ? new Decimal('1e30') : getD(id)
    const generator = g.createDesign('火源', triangle())
    const design = g.createDesign('增幅', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc)
    const from = g.addNode('sigil', 0, 0, generator)!
    const nodeId = g.addNode('sigil', 300, 0, design)!
    expect(g.connect(from, 'fire', nodeId, 'in')).toBeTruthy()
    const node = g.state.blueprint.nodes.find(n => n.id === nodeId)!
    const capacity = amplifierCapacity(g.nodeEnv(node))
    const flow = g.flow.nodes.get(nodeId)!
    expect(g.unitD(flow.info.T).div(capacity).toNumber()).toBeCloseTo(1, 10)
    expect(flow.info.util).toBe(1)
    const markup = renderToStaticMarkup(createElement(ReactFlowProvider, null,
      createElement(SigilNode, { id: nodeId, type: 'sigil', data: { nodeId }, selected: false,
        dragging: false, draggable: true, selectable: true, deletable: true, isConnectable: true,
        zIndex: 0, positionAbsoluteX: 300, positionAbsoluteY: 0 })))
    expect(markup).toContain(`${fmt(capacity, numberFormat, true)}/s`)
    expect(markup).toContain('width:100%')
  })
})
