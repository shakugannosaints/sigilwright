import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Stars } from '../../src/ui/stars/Stars'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'

function seed() {
  const g = new Game()
  g.state.ward = 2
  g.state.life.ascensions = 1
  g.state.res.crown = new Decimal('1e6')
  g.lightAll('crown')
  g.state.res.crown = new Decimal(3310)
  replaceGame(g)
  useUI.setState({ view: 'stars', starSky: 'crown' })
}
seed()

function Fixture() {
  useGameChange()
  return <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
    <header style={{ padding: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
      <button className="btn small" onClick={seed}>复现二阶冕环</button>
      <button className="btn small" onClick={() => { game.state.ward = 3; game.invalidate() }}>切换三阶界环</button>
      <span role="status">界环 {game.state.ward} 阶 · 冕晶 {game.state.res.crown.toString()} · 已点亮 {game.state.stars.length} 颗星</span>
    </header>
    <div style={{ position: 'relative', flex: 1, minHeight: 0 }}><Stars /></div><TipLayer />
  </div>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
