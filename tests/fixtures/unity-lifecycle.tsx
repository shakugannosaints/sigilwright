import Decimal from 'break_eternity.js'
import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { serialize, deserialize } from '../../src/core/save/save'
import { BAL } from '../../src/content/economy/balance'
import { ascendManaCost } from '../../src/content/economy/chapter2'
import { game, onGameReplaced, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useTicker, useUI } from '../../src/ui/store'
import { Stars } from '../../src/ui/stars/Stars'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/materials.css'

game.state.ward = 5
game.state.research = ['r.arc', 'r.ley']
game.state.life.unities = 1
game.state.res.seal = new Decimal(100)
game.state.life.sealTotal = new Decimal(100)
for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
game.invalidate()
game.buyUpgradeN('rw.seal', 2)
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))

function restore() {
  // Test purchase currencies are separate from the earned-crown ledger.
  game.state.res.stardust = new Decimal('1e120')
  game.state.res.insight = new Decimal('1e120')
  game.state.res.crown = game.state.res.crown.max(10000)
  for (const s of R.stars.all()) if (!game.state.stars.includes(s.id) && !game.lightStar(s.id)) throw new Error(`star: ${s.id}`)
  for (const r of R.research.all().filter(r => r.id.startsWith('r.d.ley.')))
    while (!game.researchMaxed(r.id)) if (!game.research(r.id)) throw new Error(`research: ${r.id}`)
}
restore()
let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.7, rot: Math.PI / 2 }).doc
doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.7 }).doc
doc = addShape(doc, 'arc', { x1: -0.9, y1: 0, x2: 0.9, y2: 0, h: 0.9 }).doc
doc = addShape(doc, 'arc', { x1: 0.9, y1: 0, x2: -0.9, y2: 0, h: 0.9 }).doc
const did = game.createDesign('流线三角', doc)
const ids = Array.from({ length: 4 }, (_, i) => game.addNode('sigil', i * 100, 0, did)!)
const pos = Object.fromEntries(ids.map((id, i) => [id, { x: i < 3 ? -0.5 + i * 0.5 : 0, y: i < 3 ? 0 : 0.7 }]))
pos.n1 = { x: 0.8, y: 0.4 }
game.setLey({ pos, lines: [{ id: 'l', a: { x: -0.9, y: 0 }, b: { x: 0.9, y: 0 } }] })

function prepare(target: number) {
  restore()
  const extra = target - game.state.life.crownTotal.toNumber()
  if (extra <= 0) return
  const base = Math.ceil(extra / game.crownCurveFactor())
  const surplus = ((base + 0.5) / game.stats.get('crown.mul')) ** (1 / BAL.ch2.ascend.pow)
    - Math.log10(BAL.ch2.ascend.threshold) + BAL.ch2.ascend.offset
  game.state.run.manaTotal = ascendManaCost(game.state.life.crownTotal).mul(Decimal.pow(10, surplus))
  if (!game.ascend().gt(0)) throw new Error('ascension did not earn crowns')
  restore()
}

function Fixture() {
  useGameChange()
  useTicker(4)
  const [history, setHistory] = useState<string[]>([])
  useEffect(() => {
    let off = game.bus.on('unity', e => setHistory(s => [...s, e.gain.toString()]))
    const offReplace = onGameReplaced(() => { off(); off = game.bus.on('unity', e => setHistory(s => [...s, e.gain.toString()])) })
    return () => { off(); offReplace() }
  }, [])
  const gain = game.unityGain()
  return <>
    <div style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <button className="btn" onClick={() => prepare(3980)}>累计至 3,980 冕晶</button>
      <button className="btn" onClick={() => prepare(5430)}>累计至 5,430 冕晶</button>
      <button className="btn" onClick={() => prepare(12000)}>累计至 12,000 冕晶</button>
      <button className="btn" onClick={() => prepare(1000000)}>累计至 100 万冕晶</button>
      <button className="btn" onClick={restore}>补全星位与地脉精研</button>
      <button className="btn" onClick={() => replaceGame(new Game(deserialize(serialize(game.state))))}>存档重载</button>
    </div>
    <pre data-testid="unity-debug" style={{ margin: '0 16px 8px' }}>{JSON.stringify({
      crowns: game.state.life.crownTotal.toString(), multiplier: game.stats.getD('seal.mul').toString(), ley: game.leySealFactor(),
      preview: gain.toString(), seals: game.state.res.seal.toString(), unities: game.state.life.unities, paid: history,
    })}</pre>
    <div style={{ position: 'relative', height: 'calc(100vh - 120px)', minHeight: 650 }}><Stars /></div>
    <Modals /><TipLayer />
  </>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
