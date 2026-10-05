import { createRoot, type Root } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { Codex } from '../../src/ui/codex/Codex'
import { TipLayer } from '../../src/ui/kit/Tip'
import { Modals } from '../../src/ui/shell/Modals'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const g = new Game()
g.state.ward = 6
g.state.life.reforges = 1
g.state.research = R.research.all().filter(r => (r.levels ?? 1) === 1).map(r => r.id)
for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e100000')
g.invalidate(); replaceGame(g)
useUI.setState(s => ({ view: 'codex', settings: { ...s.settings, guide: false, reduceMotion: true } }))
installDeviceWatch()
function Fixture() {
  const scale = useUI(s => s.settings.uiScale)
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ flex: 'none', display: 'flex', gap: 8, padding: 8 }}>
      <button onClick={() => useUI.getState().focusCodex('r.course.3.1')}>多级工程详情</button>
      <button onClick={() => useUI.getState().focusCodex('r.d.rotation')}>研修详情</button>
      <label>缩放 <select value={scale} onChange={e => useUI.setState(s => ({ settings: { ...s.settings, uiScale: Number(e.target.value) } }))}><option value="1">100%</option><option value="1.5">150%</option></select></label>
    </header>
    <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', zoom: scale }}><Codex /></div><TipLayer /><Modals />
  </main>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
