import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { deserialize, serialize } from '../../src/core/save/save'
import { initializeSaves, replaceGame, game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Native App and Worker, isolated in-memory storage. This old amplifier has
// intersecting contours and real pigment; purpose edits must preserve both.
await initializeSaves()
const g = new Game()
g.state.flags['ink.0'] = 1; g.state.ward = 6
g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
  usage: { capacity: 355, precision: .00001, symCap: 24, junctionCap: 40, ward: 6, subDepth: 10 } }
g.state.research = R.research.all().filter(r => !r.disabled && r.id !== 'r.ink.processing').map(r => r.id)
g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
for (const id of Object.keys(g.state.res)) if (id.startsWith('ink.')) g.state.res[id] = new Decimal(100)
g.state.upgrades['u.slots'] = 5; g.invalidate()
const generator = g.createDesign('元素供给', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
let drawing = addShape(emptyDoc(), 'circle', { cx: -.2, cy: 0, r: .5 }).doc
drawing = addShape(drawing, 'circle', { cx: .2, cy: 0, r: .5 }).doc
drawing = { ...drawing, shapes: drawing.shapes.map((s, i) => ({ ...s, ink: [{ from: 0, to: 1, amounts: { [i ? 'water' : 'fire']: 10 } }] })) }
const amplifier = g.createDesign('交织双圆', drawing)
const source = g.addNode('sigil', 0, 180, generator)!, target = g.addNode('sigil', 370, 180, amplifier)!
if (!g.connect(source, 'fire', target, 'in')) throw Error('Purpose fixture connection failed')
if (!replaceGame(g)) throw Error('Purpose fixture installation failed')
useUI.setState(s => ({ view: 'studio', modal: null, settings: { ...s.settings, locale: 'zh-CN', fontScale: 1,
  music: 0, sfx: 0, guide: false, geometrySound: false, perf: 'saver', promptKindChange: true } }))
const load = () => { useStudio.getState().load(amplifier); useUI.getState().openStudio(amplifier) }
function unlock() {
  if (!game.hasResearch('r.ink.processing')) game.state.research.push('r.ink.processing')
  game.invalidate()
}
function reloadSave() {
  const restored = new Game(deserialize(serialize(game.state)))
  if (!replaceGame(restored)) throw Error('Purpose fixture restore failed')
  load()
}
function addGuides() {
  const s = useStudio.getState(), d = s.doc
  s.commit({ ...d, nextSeq: d.nextSeq + 100, shapes: [...d.shapes,
    ...Array.from({ length: 100 }, (_, i) => ({ id: 'purpose-guide-' + i, seq: d.nextSeq + i,
      prim: 'circle', p: { cx: 2 + i * .02, cy: 0, r: .001 }, guide: true }))] })
}
function previewCase(name: string, purpose: 'amplifier' | 'processing') {
  let doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
  if (name === 'concentric') doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .25 }).doc
  else if (name === 'tangent') doc = addShape(doc, 'circle', { cx: 1, cy: 0, r: .5 }).doc
  else if (name === 'disjoint') doc = addShape(doc, 'circle', { cx: 1.1, cy: 0, r: .5 }).doc
  else if (name === 'open') doc = addShape(emptyDoc(), 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc
  else if (name === 'core') doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .25, rot: 0 }).doc
  else if (name === 'dual') doc = drawing
  useStudio.getState().commit({ ...doc, purpose })
}
function report() {
  const s = useStudio.getState()
  return { draftPurpose: s.doc.purpose ?? null, draftKind: game.draftAnalysis(s.doc, s.designId)?.kind,
    switchable: game.draftAnalysis(s.doc, s.designId)?.purposeSwitchable,
    savedPurpose: game.state.designs[amplifier].doc.purpose ?? null, savedKind: game.analysisFor(amplifier)?.kind,
    links: game.state.blueprint.links, rate: game.rate('fire').toString(), ready: s.solveReady,
    m: game.productionShape(amplifier)?.m, T: game.productionShape(amplifier)?.T,
    colorGain: game.economicForDesign(amplifier)?.amplifierInk?.gain.fire, inkContext: game.ctx().ink,
    sourceRate: game.economicForDesign(generator)?.total.toString(),
    inks: Object.fromEntries(Object.entries(game.state.res).filter(([id]) => id.startsWith('ink.')).map(([id, n]) => [id, n.toString()])) }
}
function Controls() { return <div className="purpose-controls">
  <span className="dim">用途切换验证 · 隔离存档</span>
  <button className="btn sm" data-purpose-unlock onClick={unlock}>解锁加工阵研习</button>
  <button className="btn sm" onClick={load}>编辑双圆</button>
  <button className="btn sm" data-purpose-blueprint onClick={() => useUI.getState().setView('blueprint')}>查看蓝图</button>
</div> }
Object.assign(window, { sigilPurposeFixture: { load, unlock, report, reloadSave, addGuides, previewCase, studio: useStudio, ui: useUI, get game() { return game } } })
if (new URLSearchParams(location.search).has('unlocked')) unlock()
load()
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}.purpose-controls{padding:6px;flex-shrink:0;display:flex;gap:6px;align-items:center;overflow-x:auto;white-space:nowrap;font-size:.7rem}.purpose-controls>*{flex:none}'
document.head.append(style)
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
