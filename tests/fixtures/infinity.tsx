import { useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { serialize, deserialize } from '../../src/core/save/save'
import { executeTestCode } from '../../src/content/testing/cheats'
import { THRESHOLD_RESEARCH } from '../../src/core/infinity/threshold'
import { game, replaceGame, applyOffline } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const initial = new Game()
executeTestCode(initial, 'whosyourdaddy')
for (const id of Object.keys(initial.state.res)) initial.state.res[id] = new Decimal(0)
for (const r of THRESHOLD_RESEARCH) for (const [id, n] of Object.entries(r.cost)) initial.state.res[id] = initial.state.res[id].add(new Decimal(n).mul(1.01))
executeTestCode(initial, 'thereisnospoon')
replaceGame(initial)
useUI.setState(s => ({ view: 'infinity', settings: { ...s.settings, guide: false, reduceMotion: false, music: 0, sfx: 0 } }))

function Fixture() {
  const [report, setReport] = useState('内存测试档 · 模拟毕业并备齐前置费用；研究和构筑实际操作')
  return <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ flex: 'none', display: 'flex', gap: 8, padding: 8, flexWrap: 'wrap', background: '#10172a', fontSize: 12 }}>
      <button className="btn sm" onClick={() => { game.simulate(300); game.bus.emit('change', undefined) }}>推进 5 分钟</button>
      <button className="btn sm" onClick={() => useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: !s.settings.reduceMotion } }))}>切换减少动态效果</button>
      <button className="btn sm" onClick={() => { replaceGame(new Game(deserialize(serialize(game.state)))); setReport('已从序列化存档读回') }}>读回存档</button>
      <button className="btn sm" onClick={() => {
        if (game.state.infinity?.reachedN0 === undefined) return
        game.state.infinity.n0RitePending = true
        replaceGame(new Game(deserialize(serialize(game.state))))
        useUI.getState().setView('infinity')
        setReport('已读回演出待确认的存档；资源与重置状态保持原样')
      }}>复现演出待确认</button>
      <button className="btn sm" onClick={() => {
        game.state.lastSeen = Date.now() - 90000
        const result = applyOffline()
        game.bus.emit('change', undefined)
        setReport(`离线原墨 +${result?.gains.infinityInk?.toFixed(2) ?? '0'}`)
      }}>模拟离开 90 秒</button>
      <span role="status" aria-label="验收结果">{report}</span>
    </header>
    <div style={{ flex: 1, minHeight: 0, position: 'relative' }}><App /></div>
  </div>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('ui')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
