import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { graduationHex } from '../../src/content/testing/graduationPresets'
import { App } from '../../src/ui/App'
import { initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Exercise real editor comparisons and economic Workers, without player storage.
await initializeSaves()
const g = new Game()
g.state.flags.started = 1; g.state.flags.ending = 1; g.state.ward = 6
g.state.upgrades['u.capacity'] = 30
g.state.research = R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink').map(r => r.id)
for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
g.invalidate()
const child = g.createDesign('滚动验收子阵', graduationHex(3))
const reference = { did: +child.slice(1), cx: -.58, cy: 0, r: .18, rot: 0 }
const saved = addShape(graduationHex(1), 'sub', reference).doc
const id = g.createDesign('滚动验收阵图', saved)
let draft = addShape(graduationHex(5), 'square', { cx: .56, cy: .1, R: .27, rot: 0 }).doc
draft = addShape(draft, 'sub', reference).doc
draft = addShape(draft, 'sub', { ...reference, cx: .58, cy: -.4, r: .14 }).doc
replaceGame(g)
useUI.getState().setSettings({ guide: false, reduceMotion: true, music: 0, sfx: 0, geometrySound: false, promptKindChange: false, perf: 'saver', performanceWarnings: false })
useUI.setState({ modal: null })
useUI.getState().openStudio(id)
Object.assign(window, { analysisScrollFixture: {
  game: g, ui: useUI, studio: useStudio,
  edit: () => useStudio.getState().commit(draft),
} })
const root = createRoot(document.getElementById('root')!)
root.render(<App />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
