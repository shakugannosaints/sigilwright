import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { replaceGame } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useUI } from '../../src/ui/store'
import { Studio } from '../../src/ui/studio/Studio'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const g = new Game()
g.state.ward = 6
g.state.research = R.research.all().map(r => r.id)
g.state.researchLv = Object.fromEntries(R.research.all().map(r => [r.id, r.levels ?? 1]))
g.state.stars = R.stars.all().map(s => s.id)
g.invalidate(); replaceGame(g)
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
useStudio.getState().set({ trial: 't.light' })
installDeviceWatch()

function Fixture() {
  const scale = useUI(s => s.settings.uiScale)
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ padding: 8, display: 'flex', gap: 10 }}>
      <button onClick={() => useStudio.getState().set({ trial: 't.light' })}>挑战</button>
      <button onClick={() => useStudio.getState().set({ trial: undefined })}>自由绘图</button>
      <label>缩放<select value={scale} onChange={e => useUI.setState(s => ({ settings: { ...s.settings, uiScale: Number(e.target.value) } }))}><option value="1">100%</option><option value="1.5">150%</option></select></label>
    </header>
    <div style={{ flex: 1, minHeight: 0, position: 'relative', '--ui-scale': scale } as React.CSSProperties}><Studio /></div><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
