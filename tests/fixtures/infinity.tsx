import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { App } from '../../src/ui/App'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { initializeSaves, game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { albumCommission, enshrine } from '../../src/content/economy/chapter6'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { useStudio } from '../../src/ui/studio/studioStore'
import { exportSave, importSave } from '../../src/core/save/save'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

await initializeSaves()
const g = new Game()
g.state.flags.started = 1; g.state.flags.altar = 1; g.state.ward = 6
g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'boundary' && r.branch !== 'infinity').map(r => r.id)
for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
for (const r of R.rules.all()) if (!r.research?.startsWith('r.infinity.')) g.state.rules[r.id] = 'mastered'
g.state.techniques = R.techniques.all().map(t => t.id)
g.invalidate()
const child = g.createDesign('毕业基础阵', graduationHex())
let finalWork = ''
for (const work of graduationSamples(Number(child.slice(1)))) {
  const id = g.createDesign(work.name, work.doc), stage = work.slot === 6 ? 2 : 3
  for (const [currency, amount] of Object.entries(albumCommission(g, work.slot, stage))) g.state.res[currency] = amount
  if (!enshrine(g, id, work.slot, stage)) throw new Error(`Graduation fixture failed: ${work.name}`)
  if (work.slot === 6) finalWork = id
}
const local = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const recursive = g.createDesign('递归试验', local)
replaceGame(g)
useUI.setState(s => ({ view: 'codex', settings: { ...s.settings, guide: false, perf: 'saver', reduceMotion: true, music: 0, sfx: 0, promptKindChange: false, performanceWarnings: false } }))
function Controls() {
  return <div className="fixture-buttons">
    <button onClick={() => { for (const [k, v] of Object.entries(albumCommission(game, 6, 3))) game.state.res[k] = v; enshrine(game, finalWork, 6, 3) }}>正常毕业</button>
    <button onClick={() => { for (const id of Object.keys(game.state.res)) game.state.res[id] = new Decimal('1e400'); game.invalidate() }}>跳过资源积累</button>
    <button onClick={() => useUI.getState().openStudio(recursive)}>打开递归试验</button>
    <button onClick={() => { replaceGame(new Game(importSave(exportSave(game.state)))); useUI.setState({ view: 'codex', modal: null }) }}>重读内存存档</button>
  </div>
}
createRoot(document.getElementById('controls')!).render(<Controls />)
createRoot(document.getElementById('ui')!).render(<App />)
Object.assign(window, { infinityTest: { ui: useUI, studio: useStudio, get game() { return game } } })
const style = document.createElement('style')
style.textContent = 'body{height:100dvh}#ui{height:calc(100dvh - 36px)}.app-root{position:relative;inset:auto;height:100%}#controls{position:fixed;bottom:0;left:0;right:0;padding:4px 8px;z-index:1000;background:var(--bg-0)}.fixture-buttons{display:flex;gap:6px;white-space:nowrap;overflow:auto}'
document.head.append(style)
