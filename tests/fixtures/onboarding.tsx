import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { BAL } from '../../src/content/economy/balance'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { Guide } from '../../src/ui/guide/Guide'
import { clearGuideFacts } from '../../src/ui/guide/facts'
import { TopBar } from '../../src/ui/shell/TopBar'
import { ResourceBar } from '../../src/ui/shell/ResourceBar'
import { useShellBounds } from '../../src/ui/shell/useShellBounds'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'

function Fixture() {
  const [nonce, setNonce] = useState(0), [probe, setProbe] = useState('')
  useShellBounds(String(nonce))
  const seed = (altar: boolean) => {
    clearGuideFacts()
    const g = new Game()
    const did = g.createDesign('教程阵图', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 1, rot: 0 }).doc)
    const generator = g.addNode('sigil', 140, 150, did)!
    const condenser = g.state.blueprint.nodes.find(n => n.type === 'condenser')!
    if (altar) g.connect(generator, 'fire', condenser.id, 'in')
    const target = R.guide.must(altar ? 'g.addAltar' : 'g.storage')
    g.state.guide.done = R.guide.all().filter(s => s.order < target.order).map(s => s.id)
    if (altar) {
      g.state.upgrades['u.ink'] = 1
      g.state.life.manaTotal = new Decimal(BAL.altarUnlockMana); g.checkUnlocks()
    }
    g.invalidate(); replaceGame(g)
    useUI.setState(s => ({ view: 'blueprint', settings: { ...s.settings, guide: true, reduceMotion: true } }))
    setNonce(n => n + 1)
  }
  useEffect(() => { seed(false) }, [])
  useEffect(() => {
    const timer = setInterval(() => setProbe(JSON.stringify({ nodes: game.state.blueprint.nodes, done: game.state.guide.done })), 150)
    return () => clearInterval(timer)
  }, [])
  return <div className="view-blueprint" style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
    <TopBar />
    <ResourceBar />
    <div style={{ padding: 8, position: 'fixed', bottom: 8, left: 8, zIndex: 1000 }}><button className="btn sm" onClick={() => seed(false)}>储存教程</button><button className="btn sm" onClick={() => seed(true)}>石台教程</button></div>
    <div key={nonce} style={{ display: 'flex', flex: 1, minHeight: 0 }}><Blueprint /><Guide /></div>
    <TipLayer /><pre hidden data-testid="tutorial-state">{probe}</pre>
  </div>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
