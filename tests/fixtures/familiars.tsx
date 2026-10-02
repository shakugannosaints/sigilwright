import Decimal from 'break_eternity.js'
import { createRoot } from 'react-dom/client'
import { ascendManaCost } from '../../src/content/economy/chapter2'
import { Game } from '../../src/core/economy/game'
import { newRun } from '../../src/core/economy/state'
import { R } from '../../src/core/registry'
import { exportSave, importSave } from '../../src/core/save/save'
import { Upgrades } from '../../src/ui/blueprint/panels'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { game } from '../../src/ui/runtime'
import { useGameChange, useTicker } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

// The fixture does not start the runtime loop or call saveNow/replaceGame; browser saves stay intact.
const seeded = new Game()
seeded.state.ward = 2
seeded.state.stars = R.stars.all().filter(s => !s.sky || s.sky === 'I' || s.sky === 'II' || s.id === 'c.hand').map(s => s.id)
game.state = seeded.state
game.invalidate('stats')
for (const f of R.familiars.all()) game.setFamiliarEnabled(f.id, f.id === 'fam.clock')
installDeviceWatch()

function readyRun() {
  game.state.run = newRun()
  game.state.run.manaTotal = ascendManaCost(game.state.life.crownTotal).mul(100)
  game.state.run.time = 60
  game.state.run.clockPeakLg = game.reforgeRate().mul(2).log10().toNumber()
  game.invalidate('flow')
}
readyRun()

function readyResearch() {
  game.state.research = []
  game.state.researchLv = {}
  game.state.researchHistory = []
  game.state.rules['st.incircle'] = 'mastered'
  for (const id of Object.keys(game.state.res)) game.state.res[id] = new Decimal(1e30)
  game.research('r.d.incircle')
  game.setFamiliarEnabled('fam.scribe', true)
  game.invalidate('stats')
}

function Fixture() {
  useGameChange()
  useTicker(2)
  return (
    <main style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start', height: '100%', overflow: 'auto' }}>
      <section style={{ maxWidth: 420 }}>
        <h1 style={{ marginBottom: 12 }}>使魔状态回归</h1>
        <p>本页使用内存测试状态，复用游戏中的升级面板。</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '16px 0' }}>
          <button className="btn" onClick={() => { game.tick(0.5); game.invalidate('flow') }}>推进一次</button>
          <button className="btn" onClick={readyRun}>准备可升阶轮次</button>
          <button className="btn" onClick={readyResearch}>准备书灵研究</button>
          <button className="btn" onClick={() => {
            game.ascend()
            game.state.res.stardust = new Decimal(1e10)
            for (const sky of ['I', 'II'] as const) game.lightAll(sky)
          }}>升阶并重新解锁</button>
          <button className="btn" onClick={() => {
            game.state = importSave(exportSave(game.state))
            game.invalidate('stats')
          }}>存档往返</button>
        </div>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify({
          钟灵开启: game.familiarEnabled('fam.clock'),
          升阶保护: game.state.automation.clockProtectAscend,
          可以升阶: game.canAscend(),
          自动重铸次数: game.state.life.reforges,
          升阶次数: game.state.life.ascensions,
          本轮魔力: game.state.run.manaTotal.toString(),
          钟灵峰值: game.state.run.clockPeakLg ?? null,
          书灵开启: game.familiarEnabled('fam.scribe'),
          只研究已点科技: game.state.automation.scribeOnlyKnown,
          内切精研等级: game.researchLevel('r.d.incircle'),
          方形科技已研究: game.hasResearch('r.square'),
          研究历史: game.state.researchHistory,
        }, null, 2)}</pre>
      </section>
      <div style={{ display: 'flex', height: 'min(650px, 90vh)', maxWidth: '100%' }}><Upgrades /></div>
      <TipLayer />
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Fixture />)
