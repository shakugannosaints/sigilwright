import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { replaceGame, game, stopLoop } from '../../src/ui/runtime'
import { useGameChange } from '../../src/ui/store'
import { LeyMap } from '../../src/ui/ley/LeyMap'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const g = new Game()
g.state.ward = 5
g.state.research.push('r.ley')
g.state.upgrades['u.slots'] = 2
g.invalidate()
const did = g.createDesign('工具验证', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
const ids = [-.5, 0, .5].map((_, i) => g.addNode('sigil', i * 100, 0, did)!)
g.setLey({ pos: Object.fromEntries(ids.map((id, i) => [id, { x: -.5 + i * .5, y: 0 }])), lines: [{ id: 'test-line', a: { x: -.5, y: .3 }, b: { x: .5, y: .3 } }] })
replaceGame(g)
function Fixture() {
  useGameChange()
  const [key, setKey] = useState(0), [mobile, setMobile] = useState(false)
  return <>
    <div style={{ position: 'fixed', inset: '48px 0 0' }} className={mobile ? 'is-mobile' : ''}><LeyMap key={key} /></div>
    <aside style={{ position: 'fixed', top: 0, left: 0, zIndex: 500 }}>
      <button onClick={() => setKey(key + 1)}>重新进入</button>
      <button onClick={() => setMobile(!mobile)}>切换手机布局</button>
      <output data-testid="ley-tools-state">{JSON.stringify({ lines: game.state.ley.lines, seen: game.state.seen.includes('help.ley.tools') })}</output>
    </aside>
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); stopLoop() })
