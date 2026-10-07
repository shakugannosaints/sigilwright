import { memo, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { addShape, applyConstruct, renameShape } from '../../src/core/sigil/ops'
import { deserialize, serialize } from '../../src/core/save/save'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { Studio } from '../../src/ui/studio/Studio'
import { Codex } from '../../src/ui/codex/Codex'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { Stars } from '../../src/ui/stars/Stars'
import { LeyMap } from '../../src/ui/ley/LeyMap'
import { Album } from '../../src/ui/album/Album'
import { Title } from '../../src/ui/title/Title'
import { useStudio } from '../../src/ui/studio/studioStore'
import { PageSearch } from '../../src/ui/kit/PageSearch'
import { BottomNav, TopBar } from '../../src/ui/shell/TopBar'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch, useDevice } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

let analyses = 0, messages = 0
const analyzeDoc: Game['analyzeDoc'] = import.meta.hot?.data.analyzeDoc ?? Game.prototype.analyzeDoc
if (import.meta.hot) import.meta.hot.data.analyzeDoc = analyzeDoc
Game.prototype.analyzeDoc = function (...args) { analyses++; return analyzeDoc.apply(this, args) }
const post: Worker['postMessage'] = import.meta.hot?.data.post ?? Worker.prototype.postMessage
if (import.meta.hot) import.meta.hot.data.post = post
Worker.prototype.postMessage = function (message: unknown, options?: StructuredSerializeOptions | Transferable[]) {
  messages++; return post.call(this, message, Array.isArray(options) ? { transfer: options } : options)
}

function body(): SigilDoc {
  let doc = addShape(emptyDoc(), 'tri', { cx: -.3, cy: .25, R: .28, rot: .2 }).doc
  doc = applyConstruct(doc, 's1', 'incircle').doc
  doc = addShape(doc, 'square', { cx: .36, cy: .23, R: .23, rot: .1 }).doc
  const vertices = R.primitives.must('tri').geom({ cx: .3, cy: -.38, R: .23, rot: .5 }).vertices
  vertices.forEach((p, i) => { const q = vertices[(i + 1) % 3]; doc = addShape(doc, 'segment', { x1: p.x, y1: p.y, x2: q.x, y2: q.y }).doc })
  return renameShape(doc, 's1', '主火核')
}
function seed(kind: 'small' | 'many' | 'nested' | 'fresh' = 'small') {
  const g = new Game()
  if (kind !== 'fresh') {
    g.state.ward = 6
    g.state.research = R.research.all().filter(r => !r.disabled && !r.retired).map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.techniques = R.techniques.all().map(r => r.id)
    g.state.flags.altar = 1; g.state.life.reforges = 1
    g.state.upgrades['u.precision'] = 30; g.state.upgrades['u.capacity'] = 100
  }
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(1e12)
  g.invalidate()
  let doc = body()
  if (kind === 'many') {
    doc = emptyDoc()
    for (let i = 0; i < 45; i++) doc = addShape(doc, 'tri', { cx: (i % 9 - 4) * .18, cy: (Math.floor(i / 9) - 2) * .22, R: .09, rot: .3 }).doc
  }
  if (kind === 'nested') {
    const leaf = g.createDesign('内层', body())
    doc = addShape(doc, 'sub', { did: +leaf.slice(1), cx: -.3, cy: -.35, r: .25, rot: 0 }).doc
  }
  const id = g.createDesign('定位演示', doc)
  g.state.blueprint.nodes.push({ id: 'far', type: 'sigil', design: id, x: 2200, y: 600 })
  replaceGame(g); useStudio.getState().load(id); useUI.getState().openStudio(id)
}
seed()
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, music: 0, sfx: 0 } }))
installDeviceWatch()

const StableStudio = memo(Studio)
function Probe() {
  const st = useStudio(), [pulse, setPulse] = useState(0)
  useEffect(() => { const timer = setInterval(() => setPulse(p => p + 1), 200); return () => clearInterval(timer) }, [])
  return <output data-testid="inspection-probe" style={{ display: 'block', fontSize: 10, overflowWrap: 'anywhere' }}>{JSON.stringify({
    pulse, analyses, messages, doc: st.doc.shapes.map(s => [s.id, s.name ?? '', s.p]), selection: st.selection, hover: st.coreHover,
    target: st.coreTarget?.id, research: game.state.research.length, resource: game.state.res.insight.toString(),
    saved: game.state.designs[st.designId ?? '']?.doc.shapes.map(s => s.name ?? ''),
  })}</output>
}
function Fixture() {
  const view = useUI(s => s.view)
  const mobile = useDevice(d => d.mobile)
  return <main style={{ height: '100dvh', display: 'grid', gridTemplateRows: 'auto auto minmax(0,1fr)', gridTemplateColumns: 'minmax(0,1fr)' }}>
    <TopBar />
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: 4 }}>
      <button className="btn sm" onClick={() => seed('small')}>载入小阵</button>
      <button className="btn sm" onClick={() => seed('many')}>载入45核</button>
      <button className="btn sm" onClick={() => seed('nested')}>载入子阵</button>
      <button className="btn sm" onClick={() => { seed('fresh'); useUI.getState().setView('codex') }}>初始研究</button>
      <button className="btn sm" onClick={() => useUI.getState().setView('title')}>测试标题页</button>
      <button className="btn sm" onClick={() => {
        const st = useStudio.getState(), id = st.designId!
        game.saveDesign(id, st.doc)
        replaceGame(new Game(deserialize(serialize(game.state)))); useStudio.getState().load(id); useUI.getState().openStudio(id)
      }}>保存并恢复</button>
      <details style={{ minWidth: 0, maxWidth: '100%' }}><summary>测试记录</summary><Probe /></details>
    </div>
    <div className="app-main" style={{ position: 'relative', minWidth: 0, minHeight: 0 }}>
      {view === 'studio' ? <StableStudio /> : view === 'codex' ? <Codex /> : view === 'blueprint' ? <Blueprint /> : view === 'stars' ? <Stars /> : view === 'ley' ? <LeyMap /> : view === 'album' ? <Album /> : view === 'title' ? <Title /> : null}
    </div>
    {mobile && <BottomNav />}<Modals /><PageSearch /><TipLayer />
  </main>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
