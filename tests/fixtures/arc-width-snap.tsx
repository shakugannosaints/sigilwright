import { createRoot, type Root } from 'react-dom/client'
import { useMemo, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc } from '../../src/core/sigil/types'
import { replaceGame, game } from '../../src/ui/runtime'
import { useEditorState, useStudio } from '../../src/ui/studio/studioStore'
import { analyze, defaultContext } from '../../src/core/sigil/analyze'
import { useUI } from '../../src/ui/store'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { addGuides, baseDrawing, matrix, RADII, targets, trace } from './arc-width-cases'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

if (!import.meta.hot?.data.initialized) {
  replaceGame(new Game())
  game.state.ward = 6
  game.state.research = R.research.all().filter(r => !r.id.startsWith('r.boundary.')).map(r => r.id)
  game.state.life.precisionBest = .02
  for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
  game.state.techniques = R.techniques.all().map(t => t.id)
  game.invalidate()
  useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, uiScale: 1 } }))
  useStudio.getState().commit(emptyDoc(), [])
  useUI.getState().resumeStudio()
  installDeviceWatch()
  if (import.meta.hot) import.meta.hot.data.initialized = true
}

function Fixture() {
  const current = useEditorState(), [radius, setRadius] = useState(.3), [rotation, setRotation] = useState(Math.PI / 2)
  const [clockwise, setClockwise] = useState(true), [rows, setRows] = useState<ReturnType<typeof matrix>>([])
  const a = useMemo(() => analyze(current.doc, defaultContext({ wardTier: 6, precision: .02, capacity: 1000 })), [current.doc])
  const state = { radius, rotation, clockwise, precision: game.precision(), tool: current.tool, selection: current.selection,
    shapes: current.doc.shapes.map(s => ({ id: s.id, prim: s.prim, guide: s.guide, p: s.p })),
    targets: targets(current.doc, clockwise), arcs: trace(current.doc, clockwise), width: a.lines.some(l => l.rule === 'st.width') }
  return <main style={{ height: '100vh', display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)' }}>
    <style>{'.studio-props { left: auto; right: 12px; bottom: auto; top: 64px; }'}</style>
    <header style={{ padding: 8, borderBottom: '1px solid var(--border)' }}>
      <strong>正五边形定宽 · 真实工坊吸附核验</strong>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
        <label>外接半径 <select aria-label="外接半径" value={radius} onChange={e => setRadius(Number(e.target.value))}>
          {RADII.map(r => <option key={r} value={r}>{r}</option>)}
        </select></label>
        <label>方向 <select aria-label="绘图方向" value={clockwise ? 'cw' : 'ccw'} onChange={e => setClockwise(e.target.value === 'cw')}>
          <option value="cw">顺时针</option><option value="ccw">逆时针</option>
        </select></label>
        <label>朝向 <select aria-label="五边形朝向" value={rotation} onChange={e => setRotation(Number(e.target.value))}>
          <option value={Math.PI / 2}>90°</option><option value={.23}>13.178°</option>
        </select></label>
        <button className="btn sm" onClick={() => current.commit(baseDrawing(radius, rotation), ['s1'])}>准备正五边形</button>
        <button className="btn sm" onClick={() => current.commit(addGuides(current.doc), current.selection)}>添加辅助圆</button>
        <button className="btn sm" onClick={() => current.set({ selection: ['s1'], tool: 'select', fitSelection: current.fitSelection + 1 })}>放大五边形</button>
        <button className="btn sm" onClick={() => { current.commit(emptyDoc(), []); current.setTool('pent') }}>手绘空画布</button>
        <button className="btn sm" onClick={() => {
          const last = [...current.doc.shapes].reverse().find(s => s.prim === 'arc')
          if (last) current.set({ selection: [last.id], tool: 'select' })
        }}>选择最新圆弧</button>
        <button className="btn sm" onClick={() => setRows(matrix())}>生成参数矩阵</button>
        <span>精度 {game.precision()} · 定宽 {state.width ? '成立' : '未成立'}</span>
      </div>
      <details style={{ fontSize: 11 }}><summary>绘图参数记录</summary>
        <pre data-testid="arc-state" style={{ maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{JSON.stringify(state)}</pre>
      </details>
      <details style={{ fontSize: 11 }}><summary>尺寸与方向矩阵</summary>
        <pre data-testid="arc-matrix" style={{ maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{JSON.stringify(rows)}</pre>
      </details>
    </header>
    <div style={{ position: 'relative', minHeight: 0 }}><Studio /></div><TipLayer />
  </main>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
