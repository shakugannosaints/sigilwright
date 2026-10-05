import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { Codex } from '../../src/ui/codex/Codex'
import { TipLayer } from '../../src/ui/kit/Tip'
import { fmt } from '../../src/core/math/format'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '@xyflow/react/dist/style.css'

// Isolated UI scenario only. Purchases use production APIs; no player storage.
function reset() {
  const g = new Game(); g.state.ward = 2; g.state.life.reforges = 1
  g.state.research = ['r.splitter', 'r.amplifier', 'r.merger', 'r.fusion']
  g.state.upgrades['u.slots'] = 2
  g.state.res.stardust = new Decimal(200)
  const generator = g.createDesign('炎核', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  const amplifier = g.createDesign('增幅阵', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc)
  g.setBlueprint({ nodes: [
    { id: 'g', type: 'sigil', design: generator, x: 0, y: 0, cfg: { combined: 1 } },
    { id: 'a', type: 'sigil', design: amplifier, x: 280, y: 0 },
    { id: 'b', type: 'sigil', design: amplifier, x: 560, y: 0 },
    { id: 'c', type: 'condenser', x: 840, y: 0 },
  ], links: [['g', 'a'], ['a', 'b'], ['b', 'c']].map(([from, to], i) => ({ id: `l${i}`, from, to, fromPort: 'out', toPort: 'in' })) })
  g.checkUnlocks(); replaceGame(g)
}
reset()
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true } }))
function Fixture() {
  useGameChange(); const [research, setResearch] = useState(false)
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <nav style={{ padding: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
      <button className="btn" onClick={() => game.research('r.amp.2')} disabled={game.hasResearch('r.amp.2')}>购买二级串联</button>
      <button className="btn" onClick={() => { setResearch(true); useUI.getState().focusCodex('r.amp.3') }}>研究详情</button>
      <button className="btn" onClick={() => { setResearch(false); reset() }}>重建夹具</button>
      <output>串联 {game.stats.get('amp.chain')} · 法力 {fmt(game.rate('mana'))}/s</output>
    </nav>
    <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>{research ? <Codex /> : <Blueprint />}</div><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
