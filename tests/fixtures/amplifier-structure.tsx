import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { initializeSaves, replaceGame, game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { exampleDrawing, referenceExamples } from '../../src/ui/codex/referenceExamples'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Real App/Worker; all storage is isolated by the HTML fixture.
await initializeSaves()
const g = new Game()
g.state.ward = 3
g.state.research = R.research.all().filter(r => !r.disabled && !r.retired && (r.tier ?? 1) <= 3).map(r => r.id)
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
g.invalidate()
const examples = referenceExamples().filter(e => e.id.startsWith('amp-'))
const designs = examples.map(e => ({ id: g.createDesign(e.id, exampleDrawing(e).doc), name: e.id }))
if (!replaceGame(g)) throw Error('Fixture installation failed')
useUI.setState(s => ({ view: 'studio', modal: null, settings: { ...s.settings, locale: 'zh-CN', fontScale: 1,
  music: 0, sfx: 0, guide: false, geometrySound: false, perf: 'saver', sigilPreviews: false } }))
function load(id: string) {
  useStudio.getState().load(id)
  useUI.getState().openStudio(id)
}
function Controls() {
  return <nav style={{ display: 'flex', gap: 8, padding: 8 }}>
    <span>隔离存档 · 增幅结构</span>
    {designs.map(d => <button className="btn sm" key={d.id} onClick={() => load(d.id)}>{d.name}</button>)}
    <button className="btn sm" onClick={() => useUI.getState().focusCodex('r.amp.wheel')}>研究轮列</button>
    <button className="btn sm" onClick={() => {
      game.state.research = game.state.research.filter(id => !id.startsWith('r.amp.') || /^\d+$/.test(id.slice(6)))
      for (const law of ['wheel', 'petals', 'tangent', 'align', 'outlets']) delete game.state.rules[`amp.${law}`]
      game.invalidate(); load(designs[0].id)
    }}>撤去结构研究</button>
  </nav>
}
load(designs[0].id)
createRoot(document.getElementById('fixture-controls')!).render(<Controls />)
createRoot(document.getElementById('root')!).render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{flex-shrink:0}'
document.head.append(style)
