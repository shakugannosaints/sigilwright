import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { paintInterval } from '../../src/core/ink/pigment'
import { App } from '../../src/ui/App'
import { game, initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Paid saves and the real production Worker, with memory-only persistence.
await initializeSaves()
const g = new Game()
g.state.flags.started = 1; g.state.flags.ending = 1; g.state.ward = 6
g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'ink').map(r => r.id)
for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.invalidate()
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const loop = g.createDesign('回环', triangle())
g.saveDesign(loop, addShape(triangle(), 'sub', { did: +loop.slice(1), cx: -.25, cy: .1, r: .35, rot: 0 }).doc)
if (!g.state.inkWorld) throw new Error('Ink fixture did not enter ℵ₀')
for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e50')
for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'similar', 'opposite'])
  if (!g.research(`r.ink.${id}`)) throw new Error(`Ink fixture research failed: ${id}`)
const red = { ...triangle(), shapes: triangle().shapes.map(s => paintInterval(s, .1, .3, { fire: 2 })) }
const child = g.createDesign('彩墨子阵', red)
let mixed = addShape(emptyDoc(), 'tri', { cx: -.35, cy: 0, R: .45, rot: 0 }).doc
mixed = addShape(mixed, 'square', { cx: .45, cy: .15, R: .3, rot: 0 }).doc
mixed = { ...mixed, shapes: mixed.shapes.map((s, i) => paintInterval(s, .1, .4, i ? { water: 3 } : { fire: 2 })) }
const local = g.createDesign('双核彩墨阵', mixed)
function parent(opposite: boolean): SigilDoc {
  const doc = addShape(addShape(emptyDoc(), 'sub', { did: +child.slice(1), cx: 0, cy: 0, r: .4, rot: 0, inkPhase: opposite ? 1 : 0 }).doc,
    'circle', { cx: 0, cy: 0, r: .4 }).doc
  return { ...doc, shapes: doc.shapes.map(s => s.prim === 'circle' ? paintInterval(s, 0, 1, opposite ? { water: 4 } : { fire: 4 }) : s) }
}
const same = g.createDesign('同相母阵', parent(false)), opposite = g.createDesign('反相母阵', parent(true)), plain = g.createDesign('无色阵', triangle())
replaceGame(g)
useUI.setState(s => ({ modal: null, settings: { ...s.settings, music: 0, sfx: 0, guide: false, geometrySound: false, perf: 'saver', promptKindChange: false } }))
const load = (id: string) => { game.state.studioDraft = undefined; useUI.getState().openStudio(id); useStudio.setState({ solveEnabled: true }) }
load(local)
function Controls() {
  const [report, setReport] = useState('')
  useEffect(() => {
    const update = () => {
      const st = useStudio.getState(), detail = game.inspectEconomicDoc(st.doc, st.designId)
      setReport(JSON.stringify({ design: st.name, ink: detail?.inspection.nodes.map(n => n.ink ?? []),
        total: detail?.economy.total.toString(), focus: st.focusShapes, ready: st.solveReady }))
    }
    update(); const timer = setInterval(update, 250); return () => clearInterval(timer)
  }, [])
  return <><div className="fixture-buttons">
    {Object.entries({ 彩墨阵: local, 同相母阵: same, 反相母阵: opposite, 无色阵: plain }).map(([name, id]) =>
      <button key={id} className="btn sm" onClick={() => load(id)}>{name}</button>)}
    <button className="btn sm" onClick={() => useUI.getState().setSettings({ locale: useUI.getState().settings.locale === 'zh-CN' ? 'en-US' : 'zh-CN' })}>切换语言</button>
    <button className="btn sm" onClick={() => useUI.getState().setSettings({ fontScale: useUI.getState().settings.fontScale === 1 ? 1.5 : 1 })}>切换大字体</button>
  </div><output data-testid="ink-analysis-state">{report}</output></>
}
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;overflow-x:auto}.fixture-buttons>.btn{flex:none;font-size:.625rem}[data-testid="ink-analysis-state"]{display:block;font:10px monospace;white-space:nowrap;overflow:hidden}'
document.head.append(style)
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
