import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { exportSave, importSave } from '../../src/core/save/save'
import { BOUNDARY_STUDIES } from '../../src/core/infinity/entry'
import { albumCommission, enshrine } from '../../src/content/economy/chapter6'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { App } from '../../src/ui/App'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Explicit, memory-only setup. All acceptance, research and native saves use live APIs.
let source = '', finalWork = ''
function beforeGraduation() {
  const g = new Game()
  g.state.flags.started = 1; g.state.flags.altar = 1; g.state.ward = 6; g.state.life.playTime = 3600
  g.state.research = R.research.all().filter(r => !BOUNDARY_STUDIES.includes(r.id as typeof BOUNDARY_STUDIES[number])).map(r => r.id)
  for (const r of R.research.all()) if ((r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.state.techniques = R.techniques.all().map(t => t.id)
  g.invalidate()
  const child = g.createDesign('毕业基础阵', graduationHex())
  for (const work of graduationSamples(Number(child.slice(1)))) {
    const id = g.createDesign(work.name, work.doc), stage = work.slot === 6 ? 2 : 3
    for (const [currency, amount] of Object.entries(albumCommission(g, work.slot, stage))) g.state.res[currency] = amount
    if (!enshrine(g, id, work.slot, stage)) throw new Error(`Fixture acceptance failed: ${work.name}`)
    if (work.slot === 6) finalWork = id
  }
  source = g.createDesign('边界探索阵', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  for (const [currency, amount] of Object.entries(albumCommission(g, 6, 3))) g.state.res[currency] = amount
  for (const id of BOUNDARY_STUDIES) for (const [currency, amount] of Object.entries(g.researchCost(id))) g.state.res[currency] = g.state.res[currency].add(amount)
  // Leave a margin for Decimal's rounded sums of very large bills.
  for (const currency of ['insight', 'aether']) g.state.res[currency] = g.state.res[currency].mul(1.1)
  g.invalidate()
  replaceGame(g)
  useUI.setState({ view: 'album', modal: null, toasts: [], studioResume: false })
}

useUI.setState(s => ({ settings: { ...s.settings, music: 0, sfx: 0, geometrySound: false, guide: false, numberFormat: 'scientific', perf: 'saver', reduceMotion: false } }))
beforeGraduation()
function Controls() {
  const [probe, setProbe] = useState('')
  useEffect(() => {
    const timer = setInterval(() => setProbe(JSON.stringify({
      graduated: Boolean(game.state.flags.ending), source, finalWork,
      studies: BOUNDARY_STUDIES.filter(id => game.hasResearch(id)),
      visible: BOUNDARY_STUDIES.filter(id => game.researchVisible(id)),
      infinity: game.state.infinity && { pending: game.state.infinity.n0RitePending, source: game.state.infinity.sourceDesign, n0: game.state.infinity.reachedN0, ink: game.state.infinity.ink.toString() },
      view: useUI.getState().view, researchCount: game.state.research.length,
      sourceRevision: game.state.designs[source]?.rev, precision: game.precision(), depth: game.economicSubDepth(),
    })), 150)
    return () => clearInterval(timer)
  }, [])
  return <>
    <div className="fixture-buttons">
      <button className="btn sm" onClick={() => { const g = new Game(); g.state.flags.started = 1; replaceGame(g); useUI.setState({ view: 'codex', modal: null }) }}>起步研究</button>
      <button className="btn sm" onClick={beforeGraduation}>毕业前一步</button>
      <button className="btn sm" onClick={() => enshrine(game, finalWork, 6, 3)}>提交最后毕业课题</button>
      <button className="btn sm" onClick={() => useUI.getState().focusCodex(BOUNDARY_STUDIES[0])}>定位边界研究</button>
      <button className="btn sm" onClick={() => useUI.getState().openStudio(source)}>打开探索阵</button>
      <button className="btn sm" onClick={() => { const view = useUI.getState().view; replaceGame(new Game(importSave(exportSave(game.state)))); useUI.setState({ view, modal: null }) }}>重读当前内存档</button>
      <button className="btn sm" onClick={() => useUI.getState().setSettings({ reduceMotion: !useUI.getState().settings.reduceMotion })}>切换低动态</button>
    </div>
    <output data-testid="entry-state">{probe}</output>
  </>
}
const controlRoot = createRoot(document.getElementById('fixture-controls')!), appRoot = createRoot(document.getElementById('root')!)
controlRoot.render(<Controls />); appRoot.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;flex-wrap:wrap}[data-testid="entry-state"]{display:block;font:10px monospace;white-space:nowrap;overflow:hidden}'
document.head.append(style)
if (import.meta.hot) import.meta.hot.dispose(() => { controlRoot.unmount(); appRoot.unmount(); style.remove() })
