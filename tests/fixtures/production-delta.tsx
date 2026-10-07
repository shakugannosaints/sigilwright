import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { R } from '../../src/core/registry'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { designRate, productionAnalysis } from '../../src/ui/studio/metrics'
import { economicDetail } from '../../src/ui/sigil/economicPreview'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

game.state.ward = 6; game.state.research = R.research.all().map(r => r.id)
game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
game.state.flags['legacy.subDepth'] = 9; game.invalidate()
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false, numberFormat: 'scientific' } }))
installDeviceWatch()
const frame = addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc, 'circle', { cx: 0, cy: 0, r: .8 }).doc
const recursive = game.createDesign('递归变化对照', frame)
game.saveDesign(recursive, addShape(frame, 'sub', { did: +recursive.slice(1), cx: 0, cy: 0, r: .9, rot: 0 }).doc)
const inscribed = game.createDesign('铭文变化对照', { ...frame, ins: { text: 'ABC'.repeat(4) } })
const amplifier = game.createDesign('增幅变化对照', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc)
const load = (id: string) => {
  game.state.studioDraft = undefined
  useStudio.getState().load(id); useUI.setState({ studioDesign: id, studioResume: true })
}
load(recursive)
function Probe() {
  const [saved, setSaved] = useState('')
  useEffect(() => {
    const timer = setInterval(() => {
      const id = useStudio.getState().designId, d = id && game.state.designs[id]
      if (d) setSaved(JSON.stringify({ savedRate: designRate(productionAnalysis(game.analysisFor(d.id)!, economicDetail(game, d.doc, d.id)), game).toString(),
        revision: d.rev, pending: document.querySelector('.studio-analysis')?.getAttribute('aria-busy') }))
    }, 200)
    return () => clearInterval(timer)
  }, [])
  const edit = () => {
    const { designId, doc, commit } = useStudio.getState()
    const refs = doc.shapes.filter(s => s.prim === 'sub').length
    commit(designId === recursive ? addShape(doc, 'sub', { did: +recursive.slice(1), cx: 0, cy: 0, r: .9 - refs * .01, rot: 0 }).doc
      : designId === inscribed ? { ...doc, ins: { text: 'ABC'.repeat(8) } }
        : addShape(doc, 'circle', { cx: .1, cy: .05, r: .6 }).doc)
  }
  return <header style={{ padding: 8, flexShrink: 0 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <button className="btn sm" onClick={() => load(recursive)}>递归阵图</button>
      <button className="btn sm" onClick={() => load(inscribed)}>普通铭文</button>
      <button className="btn sm" onClick={() => load(amplifier)}>增幅阵图</button>
      <button className="btn sm" onClick={edit}>修改当前阵图</button>
      <button className="btn sm" onClick={() => {
        const s = useStudio.getState(), count = s.doc.shapes.filter(shape => shape.prim === 'segment').length
        let doc = s.doc
        for (let i = 0; i < 4; i++) doc = addShape(doc, 'segment', { x1: -.3, y1: -.35 + (count + i) * .025, x2: .3, y2: -.35 + (count + i) * .025 }).doc
        s.commit(doc)
      }}>增加本层负载</button>
      <button className="btn sm" onClick={() => {
        const s = useStudio.getState(); s.commit({ ...s.doc, shapes: s.doc.shapes.filter(shape => shape.prim !== 'sub') })
      }}>移除全部子阵</button>
    </div>
    <output data-testid="saved-production" style={{ fontSize: 10, overflowWrap: 'anywhere' }}>{saved}</output>
  </header>
}
const root = createRoot(document.getElementById('root')!)
root.render(<main style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
  <Probe /><div style={{ position: 'relative', flex: 1, minHeight: 0 }}><Studio /></div><TipLayer />
  <nav className="m-nav">工坊 · 保存变化验收</nav>
</main>)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
