import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { game, replaceGame } from '../../src/ui/runtime'
import { useTicker } from '../../src/ui/store'
import { Upgrades } from '../../src/ui/blueprint/panels'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'

const g = new Game()
g.state.ward = 4
g.state.life.ascensions = 1
g.state.life.unities = 1
g.state.stars = ['s2.gate']
g.state.run.manaTotal = new Decimal('1e100')
g.state.res.crown = new Decimal('1e8')
g.state.automation.ascendTarget = 'gain'
for (const f of R.familiars.all()) g.state.familiars[f.id] = false
g.invalidate(); replaceGame(g)

function Fixture() {
  useTicker(4)
  return <main style={{ height: '100vh', overflow: 'auto', padding: 20, display: 'flex', gap: 20 }}>
    <section><h1>冕晶自动化回归</h1>
      <button className="btn" onClick={() => { game.runFamiliars(); game.invalidate() }}>推进一次</button>
      <p role="status">升阶次数 {game.state.life.ascensions} · 冕晶灌注 {game.state.upgrades['u.crown.force'] ?? 0} 级</p>
    </section><Upgrades /><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
