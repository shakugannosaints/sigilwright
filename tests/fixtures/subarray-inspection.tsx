import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { importDesignPackage } from '../../src/core/save/designPackage'
import { game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { setLocale } from '../../src/i18n'
import reported from './recursive-display-code.txt?raw'
import reportedLoad from './recursive-load-code.txt?raw'
import reportedOverload from './recursive-overload-code.txt?raw'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const counts = { analyses: 0, jobs: 0, economicJobs: 0, errors: 0 }
const analyze = game.analyzeDoc.bind(game)
game.analyzeDoc = (...args) => { counts.analyses++; return analyze(...args) }
const post = Worker.prototype.postMessage
Worker.prototype.postMessage = function (message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
  counts.jobs++
  if (message && typeof message === 'object' && 'inspect' in message) counts.economicJobs++
  const send = post.bind(this)
  if (Array.isArray(options)) send(message, options)
  else send(message, options)
}
const onError = () => { counts.errors++ }
window.addEventListener('error', onError)
game.state.ward = 6
game.state.research = R.research.all().map(r => r.id)
for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
game.state.flags['legacy.subDepth'] = 9
game.state.life.precisionBest = .02
game.invalidate()
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false, numberFormat: 'scientific' } }))
installDeviceWatch()
const reportId = game.importDesignBundle(importDesignPackage(reported)).roots[0]
const loadId = game.importDesignBundle(importDesignPackage(reportedLoad)).roots[0]
const overloadId = game.importDesignBundle(importDesignPackage(reportedOverload)).roots[0]
let simple = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc
const simpleId = game.createDesign('九层自引用', simple)
simple = addShape(simple, 'sub', { did: Number(simpleId.slice(1)), cx: 0, cy: 0, r: .3, rot: 0 }).doc
game.saveDesign(simpleId, simple)
const leaf = game.createDesign('叶阵', addShape(emptyDoc(), 'hex', { cx: 0, cy: 0, R: .7, rot: 0 }).doc)
let parallel = emptyDoc()
for (let i = 0; i < 20; i++) parallel = addShape(parallel, 'sub', {
  did: Number(leaf.slice(1)), cx: (i % 5 - 2) * .32, cy: (Math.floor(i / 5) - 1.5) * .32, r: .12, rot: 0,
}).doc
const parallelId = game.createDesign('二十份共享子阵', parallel)
const areaLeaf = game.createDesign('面积负载叶阵', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
const areaDoc = addShape(emptyDoc(), 'sub', { did: Number(areaLeaf.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc
const areaId = game.createDesign('面积负载', areaDoc)
const smallerId = game.createDesign('半径减半', { ...areaDoc, shapes: areaDoc.shapes.map(s => ({ ...s, p: { ...s.p, r: .2 } })) })
const anchoredId = game.createDesign('圆心锚定', addShape(areaDoc, 'segment', { x1: -.8, y1: 0, x2: .8, y2: 0 }).doc)
let paged = emptyDoc()
for (let i = 0; i < 13; i++) {
  const child = game.createDesign(`分页叶阵 ${i + 1}`, addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4 + i * .01, rot: 0 }).doc)
  paged = addShape(paged, 'sub', { did: Number(child.slice(1)), cx: (i % 4 - 1.5) * .32,
    cy: (Math.floor(i / 4) - 1.5) * .32, r: .12, rot: 0 }).doc
}
const pagedId = game.createDesign('十三种子阵分页', paged)
function load(id: string) { useStudio.getState().load(id); useUI.setState({ studioDesign: id, studioResume: true }) }
load(loadId)

function Probe() {
  const [text, setText] = useState('')
  useEffect(() => {
    const timer = setInterval(() => setText(JSON.stringify({ ...counts,
      focused: useStudio.getState().focusShapes?.length ?? 0,
      pending: document.querySelector('.studio-analysis')?.getAttribute('aria-busy'),
    })), 200)
    return () => clearInterval(timer)
  }, [])
  return <header style={{ padding: 8, flexShrink: 0, borderBottom: '1px solid var(--line-soft)' }}>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button className="btn sm" onClick={() => load(reportId)}>玩家阵图 · 八份重合</button>
      <button className="btn sm" onClick={() => load(loadId)}>玩家阵图 · 负载对照</button>
      <button className="btn sm" onClick={() => load(overloadId)}>玩家阵图 · 极大品质负载</button>
      <button className="btn sm" onClick={() => load(simpleId)}>九层自引用</button>
      <button className="btn sm" onClick={() => load(parallelId)}>二十份共享子阵</button>
      <button className="btn sm" onClick={() => load(pagedId)}>十三种子阵分页</button>
      <button className="btn sm" onClick={() => load(areaId)}>面积负载</button>
      <button className="btn sm" onClick={() => load(smallerId)}>半径减半</button>
      <button className="btn sm" onClick={() => load(anchoredId)}>圆心锚定</button>
      <button className="btn sm" onClick={() => setLocale('zh-CN')}>中文</button>
      <button className="btn sm" onClick={() => setLocale('en-US')}>English</button>
    </div>
    <output data-testid="inspection-counts" style={{ fontSize: 10, overflowWrap: 'anywhere' }}>{text}</output>
  </header>
}
const root = createRoot(document.getElementById('root')!)
root.render(<main style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
  <Probe /><div style={{ position: 'relative', flex: 1, minHeight: 0 }}><Studio /></div><TipLayer />
  <nav className="m-nav" aria-label="底部导航">工坊 · 子阵展开验收</nav>
</main>)
if (import.meta.hot) import.meta.hot.dispose(() => {
  root.unmount(); game.analyzeDoc = analyze; Worker.prototype.postMessage = post
  window.removeEventListener('error', onError)
})
