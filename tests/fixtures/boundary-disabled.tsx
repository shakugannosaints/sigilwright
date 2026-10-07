import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { exportSave, importSave } from '../../src/core/save/save'
import { BOUNDARY_STUDIES } from '../../src/content/economy/boundary-research'
import { executeTestCode } from '../../src/content/testing/cheats'
import { albumCommission, enshrine } from '../../src/content/economy/chapter6'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import oldDemo from '../../docs/reviews/2026-10-07/n0-playthrough/n1-completed.txt?raw'
import { App } from '../../src/ui/App'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Memory-only acceptance fixture. Graduation, cheats and saves use the actual game APIs.
let finalWork = '', lastAction = ''
function beforeGraduation() {
  const g = new Game()
  g.state.flags.started = 1; g.state.flags.altar = 1; g.state.ward = 6
  g.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
  for (const r of R.research.all()) if (!r.disabled && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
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
  for (const [currency, amount] of Object.entries(albumCommission(g, 6, 3))) g.state.res[currency] = amount
  lastAction = '毕业前一步'
  replaceGame(g)
  useUI.setState({ view: 'album', modal: null, toasts: [], studioResume: false })
}

useUI.setState(s => ({ settings: { ...s.settings, music: 0, sfx: 0, geometrySound: false, guide: false, numberFormat: 'scientific', perf: 'saver' } }))
beforeGraduation()
function Controls() {
  const [probe, setProbe] = useState('')
  useEffect(() => {
    const update = () => setProbe(JSON.stringify({
      action: lastAction, graduated: !!game.state.flags.ending,
      visible: BOUNDARY_STUDIES.filter(id => game.researchVisible(id)),
      active: BOUNDARY_STUDIES.filter(id => game.hasResearch(id)),
      infinityPresent: 'infinity' in game.state, precision: game.precision(),
      researchCount: game.state.research.length, designCount: game.state.designOrder.length,
      albumCount: game.state.album.length, view: useUI.getState().view,
    }))
    update()
    const timer = setInterval(update, 150)
    return () => clearInterval(timer)
  }, [])
  return <>
    <div className="fixture-buttons">
      <button className="btn sm" onClick={beforeGraduation}>毕业前一步</button>
      <button className="btn sm" onClick={() => { enshrine(game, finalWork, 6, 3); lastAction = '正常毕业' }}>提交最后毕业课题</button>
      <button className="btn sm" onClick={() => { executeTestCode(game, 'blacksheepwall'); lastAction = 'blacksheepwall' }}>全部研究作弊码</button>
      <button className="btn sm" onClick={() => { executeTestCode(game, 'whosyourdaddy'); lastAction = 'whosyourdaddy' }}>全解锁作弊码</button>
      <button className="btn sm" onClick={() => { replaceGame(new Game(importSave(oldDemo.trim()))); useUI.setState({ view: 'codex', modal: null }); lastAction = '旧演示存档' }}>载入旧无穷演示存档</button>
      <button className="btn sm" onClick={() => {
        const id = 'd10', d = game.state.designs[id]
        if (d) {
          const blueprint = JSON.stringify(game.state.blueprint), mana = game.state.res.mana.toString()
          game.saveDesign(id, d.doc)
          lastAction = JSON.stringify(game.state.blueprint) === blueprint && game.state.res.mana.eq(mana) ? '保存回环未重置' : '保存异常'
        }
      }}>保存旧回环</button>
      <button className="btn sm" onClick={() => { replaceGame(new Game(importSave(exportSave(game.state)))); useUI.setState({ view: 'codex', modal: null }); lastAction = '重读普通存档' }}>重读当前内存档</button>
    </div>
    <output data-testid="withdrawal-state">{probe}</output>
  </>
}
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;flex-wrap:wrap}[data-testid="withdrawal-state"]{display:block;font:10px monospace;white-space:nowrap;overflow:hidden}'
document.head.append(style)
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
