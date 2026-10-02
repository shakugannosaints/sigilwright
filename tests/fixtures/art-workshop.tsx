import { createRoot } from 'react-dom/client'
import { useEffect } from 'react'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { newSpeedrun } from '../../src/core/economy/speedrun'
import { deserialize } from '../../src/core/save/save'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { enshrine } from '../../src/content/economy/chapter6'
import { App } from '../../src/ui/App'
import { game, replaceGame, stopLoop } from '../../src/ui/runtime'
import { useUI, type View } from '../../src/ui/store'
import { Icon } from '../../src/ui/kit/Icon'
import { SystemEmblem, FamiliarEmblem, ProgressStamp, SYSTEM_EMBLEMS, type SystemEmblemName } from '../../src/ui/art/Emblem'
import { SigilThumb } from '../../src/ui/sigil/render'
import checkpoint from './sim/ch6_220h.txt?raw'
import { nestedPattern } from './nested-pattern'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

const query = new URLSearchParams(location.search)
let geometryChanges = 0, inscriptionChanges = 0, analysisJobs = 0, bitmapJobs = 0
const NativeWorkerForCleanup = window.Worker
if (query.has('operations')) {
  window.Worker = class extends NativeWorkerForCleanup {
    private fixturePath: string
    constructor(url: string | URL, options?: WorkerOptions) { super(url, options); this.fixturePath = String(url) }
    postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
      if (this.fixturePath.includes('analysis.worker')) analysisJobs++
      if (this.fixturePath.includes('nested.worker')) bitmapJobs++
      if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions)
      else super.postMessage(message, transferOrOptions)
    }
  }
}
const seeded = new Game(deserialize(checkpoint))
if (query.has('speedrun')) seeded.state.speedrun = newSpeedrun()
seeded.state.album = []
delete seeded.state.flags.ending
seeded.state.ward = 6
for (const r of R.rules.all()) seeded.state.rules[r.id] = 'mastered'
seeded.invalidate()
replaceGame(seeded)
const child = game.createDesign('基准六芒', graduationHex(2))
const works = graduationSamples(Number(child.slice(1))).map(w => ({ ...w, id: game.createDesign(w.name, w.doc) }))
if (query.has('inscribed')) {
  for (const id of ['r.ins','r.ins2','r.ins3','r.ins4','r.ins.layout']) if (!game.state.research.includes(id)) game.state.research.push(id)
  game.invalidate()
  game.saveDesign(works[4].id, { ...works[4].doc, ins: { text: 'ASTRA 123 ASTRA 123', layout: 'double' } })
}
if (query.get('state') === 'collected') {
  game.state.life.sealTotal = new Decimal(1000)
  if (!game.state.research.includes('r.d.vesica')) game.state.research.push('r.d.vesica')
  game.state.researchLv['r.d.vesica'] = 2
  game.invalidate()
  for (const work of works) enshrine(game, work.id, work.slot)
}
const amp = game.createDesign('同心增幅器', addShape(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc, 'circle', { cx: 0, cy: 0, r: .7 }).doc)
const nodes = [
  { id: 'art-source', type: 'sigil', design: works[4].id, x: 60, y: 100 },
  { id: 'art-source2', type: 'sigil', design: works[2].id, x: 60, y: 340 },
  { id: 'art-amp', type: 'sigil', design: amp, x: 370, y: 180 },
  { id: 'art-altar', type: 'altar', x: 710, y: 210 },
] as const
game.setBlueprint({ nodes: nodes.map(n => ({ ...n })), links: [] })
game.connect('art-source', 'fire', 'art-amp', 'in')
game.connect('art-source2', 'fire', 'art-amp', 'in')
game.connect('art-amp', 'out', 'art-altar', 'in')
game.setLey({ pos: { 'art-source': { x: -.5, y: .35 }, 'art-source2': { x: -.5, y: -.35 }, 'art-amp': { x: .05, y: 0 }, 'art-altar': { x: .55, y: 0 } },
  lines: [{ id: 'art-line1', a: { x: -.5, y: -.8 }, b: { x: -.5, y: .8 } }, { id: 'art-line2', a: { x: -.85, y: 0 }, b: { x: .85, y: 0 } }] })
if (query.get('state') === 'empty') game.setBlueprint({ nodes: [], links: [] })
if (query.get('state') === 'partial') {
  game.state.stars = game.state.stars.slice(0, 2)
  game.invalidate()
}
if (query.get('state') === 'fresh-stars') {
  game.state.stars = []
  game.state.res.stardust = new Decimal(1e9)
  game.invalidate()
}
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: query.get('motion') !== 'on', music: 0, sfx: 0, geometrySound: false,
  uiScale: Number(query.get('scale') ?? 1), layout: query.get('mobile') === '1' ? 'mobile' : 'auto' } }))
const view = query.get('view') ?? 'studio'
if (view === 'studio' && query.get('drawing') === 'dense') {
  const pattern = nestedPattern(2, query.has('rays'))
  replaceGame(pattern.g)
  if (query.has('inscribed')) game.saveDesign(pattern.id, { ...game.state.designs[pattern.id].doc, ins: { text: 'ASTRA 123', layout: 'double' } })
  useUI.getState().openStudio(pattern.id)
} else if (view === 'studio') useUI.getState().openStudio(works[query.get('drawing') === 'simple' ? 0 : 4].id)
else if (view !== 'components') useUI.getState().setView(view as View)
if (query.get('modal') === 'settings') useUI.getState().setModal({ kind: 'settings' })

function Components() {
  return <main style={{ maxWidth: 1080, margin: '32px auto', padding: 24, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
    <section className="panel"><div className="panel-title">控件状态 · 操作</div><div style={{ padding: 20, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <button className="btn">普通按钮</button><button className="btn primary">主要操作</button><button className="btn ley">当前选择</button>
      <button className="btn" disabled>条件未满足</button><button className="btn danger">危险操作</button>
      <input className="field" defaultValue="法阵命名与参数" aria-label="普通输入" /><input className="field bad" defaultValue="参数格式有误" aria-label="错误输入" />
      <span className="chip gold">已掌握</span><span className="chip ley">已选中</span><span className="chip warn">负荷过高</span>
    </div></section>
    <section className="panel"><div className="panel-title">字体 · 数值 · 功能符号</div><div style={{ padding: 20 }}>
      <h2 className="serif">法阵工学</h2><p>以几何为文法，以星辰为墨。</p><p className="dim">辅助说明：结构、线条与材料的层级。</p>
      <p className="mono">128.64 /s · ×3.25 · 1.2e128</p><div style={{ display: 'flex', gap: 18 }}>{['studio','blueprint','ley','stars','codex','album'].map(name => <Icon key={name} name={name} size={24} />)}</div>
    </div></section>
    <section className="panel" style={{ gridColumn: '1 / -1' }}><div className="panel-title">真实几何 · 三种显示尺寸</div><div style={{ padding: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-around' }}>
      {[48, 96, 256].map(size => <SigilThumb key={size} doc={works[4].doc} analysis={game.analysisFor(works[4].id)} size={size} />)}
    </div></section>
    <section className="panel" style={{ gridColumn: '1 / -1', display: 'flex', gap: 14, alignItems: 'center', padding: 16 }}>
      {(Object.keys(SYSTEM_EMBLEMS) as SystemEmblemName[]).map(name => <SystemEmblem key={name} name={name} />)}
      {(['clock','book','craft'] as const).map(kind => <FamiliarEmblem key={kind} kind={kind} size={40} />)}
      <ProgressStamp tier={6} /><ProgressStamp kind="collection" /><ProgressStamp kind="event" />
    </section>
  </main>
}
document.body.dataset.artFixture = view
function FrozenApp() {
  // The production shell starts its loop in a child effect; freeze only this
  // isolated fixture afterwards so before/after frames have identical values.
  useEffect(() => { if (!query.has('live')) stopLoop() }, [])
  return <App />
}
// A screenshot may otherwise race font swaps and the responsive canvas fit.
void document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
  document.body.dataset.artReady = 'true'
})))
const root = createRoot(document.getElementById('ui')!)
root.render(view === 'components' ? <Components /> : <FrozenApp />)
if (query.has('operations')) {
  const report = document.createElement('aside')
  report.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:3000;padding:8px;background:#15191d;color:white;font:12px monospace'
  const start = document.createElement('button'), read = document.createElement('button'), shift = document.createElement('button'), status = document.createElement('output')
  start.textContent = '开始渲染测量'; read.textContent = '读取渲染统计'; shift.textContent = '模拟 Shift 点击重铸'
  const writeReport = () => { status.textContent = JSON.stringify({ geometryChanges, inscriptionChanges, analysisJobs, bitmapJobs, view: useUI.getState().view, reforges: game.state.life.reforges, designs: game.state.designOrder.length }) }
  start.onclick = () => {
    observer.disconnect()
    geometryChanges = inscriptionChanges = analysisJobs = bitmapJobs = 0
    for (const svg of document.querySelectorAll('[data-studio-layer]')) observer.observe(svg, { subtree: true, childList: true, attributes: true, characterData: true })
    writeReport()
  }
  const observer = new MutationObserver(records => {
    for (const r of records) {
      const target = r.target instanceof Element ? r.target : r.target.parentElement
      if (target?.closest('[data-studio-layer="geometry"]')) geometryChanges++
      if (target?.closest('[data-studio-layer="inscription"]')) inscriptionChanges++
    }
  })
  read.onclick = writeReport
  shift.onclick = () => { document.querySelector('[data-guide="reforge"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); writeReport() }
  status.setAttribute('data-testid', 'operation-report')
  report.append(start, read, shift, status); document.body.append(report)
  if (import.meta.hot) import.meta.hot.dispose(() => { observer.disconnect(); report.remove(); window.Worker = NativeWorkerForCleanup })
}
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); stopLoop() })
