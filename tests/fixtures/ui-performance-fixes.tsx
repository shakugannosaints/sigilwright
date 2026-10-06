import { memo, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game } from '../../src/ui/runtime'
import { Guide } from '../../src/ui/guide/Guide'
import { useStudio } from '../../src/ui/studio/studioStore'
import { usePreview } from '../../src/ui/studio/usePreview'
import { useGameChange, useTicker, useUI } from '../../src/ui/store'
import { DisplayActivity } from '../../src/ui/kit/DisplayActivity'
import { MobileSheet, openSheet } from '../../src/ui/kit/MobileSheet'
import { useDevice } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/mobile.css'

const source = game.analyzeDoc.bind(game)
let analyses = 0, changes = 0
game.analyzeDoc = (...args) => { analyses++; return source(...args) }
const tri = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
function prepare() {
  game.state = new Game().state; game.invalidate()
  game.state.guide.done = ['g.draw', 'g.undo']
  useStudio.setState({ doc: tri(), designId: undefined, selection: [], trial: undefined })
  useUI.setState(s => ({ view: 'studio', settings: { ...s.settings, guide: false, sfx: 0, music: 0 } }))
  analyses = 0
}
prepare()

function PreviewDriver() {
  const doc = useStudio(s => s.doc)
  const result = usePreview(doc)
  return <output data-testid="preview">{JSON.stringify({ cores: result.analysis.cores.length, pending: result.pending })}</output>
}
const CounterPanel = memo(function CounterPanel({ name }: { name: string }) {
  const tick = useTicker(4), version = useGameChange(), [text, setText] = useState('保留内容')
  const observed = useMemo(() => changes, [version])
  return <section><input aria-label={name} value={text} onChange={e => setText(e.target.value)} />
    <output data-testid={name}>{JSON.stringify({ tick, observed, text })}</output></section>
})
function Fixture() {
  useTicker(3)
  const [mode, setMode] = useState<'guide' | 'panels'>('guide'), [epoch, setEpoch] = useState(0), [covered, setCovered] = useState(false)
  const view = useUI(s => s.view)
  const circle = () => useStudio.setState(s => ({ doc: addShape(s.doc, 'circle', { cx: 0, cy: 0, r: .6 }).doc }))
  return <main className="audit-fixture" style={{ padding: 20, height: '100dvh' }}>
    <style>{'.audit-fixture .m-sheet { top: 220px; }'}</style>
    <h1>界面性能与行为回归</h1>
    <p>隔离内存场景，未启动游戏主循环。</p>
    <nav><button className="btn" onClick={() => { setMode('guide'); useDevice.getState().setPref('desktop') }}>教程场景</button>
      <button className="btn" onClick={() => { setMode('panels'); useDevice.getState().setPref('mobile'); openSheet('audit', 'first') }}>抽屉场景</button></nav>
    {mode === 'guide' ? <>
      <button className="btn" onClick={() => { prepare(); setEpoch(n => n + 1) }}>重置教程</button>
      <button className="btn" onClick={() => useStudio.setState(s => ({ selection: [s.doc.shapes[0].id] }))}>选择图元</button>
      <button className="btn" onClick={circle}>加入外接圆</button>
      <button className="btn" onClick={() => { circle(); useUI.setState({ view: 'codex' }) }}>离开并加入外接圆</button>
      <button className="btn" onClick={() => useUI.setState({ view: 'studio' })}>返回工坊</button>
      <pre data-testid="guide-state">{JSON.stringify({ view, analyses, done: game.state.guide.done })}</pre>
      {view === 'studio' && <PreviewDriver key={`preview-${epoch}`} />}<Guide key={`guide-${epoch}`} />
    </> : <>
      <button className="btn" onClick={() => { changes++; game.bus.emit('change', undefined) }}>触发数据变化</button>
      <button className="btn" onClick={() => setCovered(v => !v)}>切换遮挡</button>
      <output data-testid="covered">{String(covered)}</output>
      <DisplayActivity active={!covered}>
        <MobileSheet id="audit" tabs={[
          { id: 'first', label: '第一页', content: <CounterPanel name="first-panel" /> },
          { id: 'second', label: '第二页', content: <CounterPanel name="second-panel" /> },
        ]} />
      </DisplayActivity>
    </>}
  </main>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); game.analyzeDoc = source })
