import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { Upgrades } from '../../src/ui/blueprint/panels'
import { MobileSheet, openSheet } from '../../src/ui/kit/MobileSheet'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { game } from '../../src/ui/runtime'
import { TrialBar } from '../../src/ui/studio/TrialBar'
import { useStudio } from '../../src/ui/studio/studioStore'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/mobile.css'

// In-memory late-game state; no loop, save writes or replacement of player saves.
game.state = new Game().state
game.state.ward = 6
game.state.stars = R.stars.all().map(s => s.id)
game.state.research = R.research.all().map(r => r.id)
game.invalidate('stats')
installDeviceWatch()
openSheet('bp', 'upgrades')
useStudio.getState().set({ trial: 't.circles' })
const analysis = game.analyzeDoc(useStudio.getState().doc)

function Fixture() {
  const [view, setView] = useState('upgrades')
  const trial = useStudio(s => s.trial)
  return <div className="app-root" style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
    <div style={{ display: 'flex', flex: 'none', gap: 8, padding: 6 }}>
      <button className="btn" onClick={() => setView('upgrades')}>升级回归</button>
      <button className="btn" onClick={() => { useStudio.getState().set({ trial: 't.circles' }); setView('trial') }}>试炼回归</button>
    </div>
    {view === 'upgrades' ? <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
      <MobileSheet id="bp" tabs={[
        { id: 'library', label: '阵图库', content: <div>阵图库</div>, guide: 'sheet-library' },
        { id: 'upgrades', label: '升级', content: <Upgrades />, guide: 'sheet-upgrades' },
      ]} />
    </div> : <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
      {trial ? <TrialBar id={trial} res={{ a: analysis, score: 123456789, issues: [] }} /> : <p>试炼已退出</p>}
    </div>}
    <nav className="m-nav" aria-label="底部导航">蓝图 · 工坊 · 阵律 · 星图</nav>
    <TipLayer />
  </div>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
