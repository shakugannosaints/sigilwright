import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { App } from '../../src/ui/App'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { deserialize, serialize } from '../../src/core/save/save'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import '@xyflow/react/dist/base.css'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

await initializeSaves()
const g = new Game()
g.state.ward = 6
g.state.upgrades['u.capacity'] = 30
g.state.life.reforges = 1
g.state.life.ascensions = 1
g.state.stars = R.stars.all().map(s => s.id)
g.state.research = R.research.all().filter(r => !r.disabled && !r.retired).map(r => r.id)
g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e20')
g.invalidate()
let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: .2 }).doc
doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .35 }).doc
const id = g.createDesign('字体大小演示', doc)
g.addNode('sigil', 50, 120, id)
g.addNode('sigil', 400, 120, id)
g.state.album = [{ id: 'a1', did: id, name: '字体大小演示', doc, P: 12345678, at: g.state.life.playTime, sig: [], named: [], slot: 0, stage: 3 }]
const compact = new URLSearchParams(location.search).get('case') === 'compact'
if (compact) {
  g.state.life.reforges = 0
  g.state.life.ascensions = 0
  g.state.stars = []
  g.state.run.manaTotal = new Decimal('4.65e7')
  g.state.research = g.state.research.filter(id => id !== 'r.ray')
  g.state.res.insight = new Decimal(0)
  g.state.pin = 'r.ray'
  g.invalidate()
}
// Enter with the same normalized unlocks and flags that the preview worker will read.
replaceGame(new Game(deserialize(serialize(g.state))))
useUI.setState(s => ({ view: compact ? 'blueprint' : 'codex', settings: { ...s.settings, guide: compact, perf: 'saver', reduceMotion: true, performanceWarnings: false, music: 0, sfx: 0 } }))
createRoot(document.getElementById('ui')!).render(<App />)
