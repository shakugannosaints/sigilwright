import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { deserialize } from '../../src/core/save/save'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Stars } from '../../src/ui/stars/Stars'
import { Upgrades } from '../../src/ui/blueprint/panels'
import { togglePin } from '../../src/core/economy/pin'
import { Projects } from '../../src/ui/codex/Projects'
import { Codex } from '../../src/ui/codex/Codex'
import { Album } from '../../src/ui/album/Album'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'

// The HTML harness provides memory-only storage. User saves are never involved.
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
function Fixture() {
  useGameChange()
  const [page, setPage] = useState('stars'), [error, setError] = useState('')
  async function checkpoint(chapter: number | string) {
    const response = await fetch(`/tools/simulator/.audit/skilled-${typeof chapter === 'number' ? `ward${chapter}` : chapter}.txt`)
    if (!response.ok) { setError('请先生成 .audit 中的 skilled 章节检查点'); return }
    replaceGame(new Game(deserialize(await response.text())))
    setError('')
  }
  return <>
    <nav style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {[1, 2, 3, 4, 5, 6].map(n => <button className="btn" key={n} onClick={() => void checkpoint(n)}>第 {n} 章检查点</button>)}
      {[2, 3, 4, 5, 6].map(n => <button className="btn" key={`before${n}`} onClick={() => void checkpoint(`before-ward${n}`)}>晋级 {n} 前</button>)}
      <button className="btn" onClick={() => void checkpoint('before-reforge')}>首次重铸前</button>
      <button className="btn" onClick={() => void checkpoint('before-ascend')}>首次升阶前</button>
      <button className="btn" onClick={() => void checkpoint('before-unify')}>首次归一前</button>
      <button className="btn" onClick={() => setPage('stars')}>重置与星图</button>
      <button className="btn" onClick={() => setPage('upgrades')}>成长与自动化</button>
      <button className="btn" onClick={() => setPage('album')}>作品验收</button>
      <button className="btn" onClick={() => setPage('projects')}>阶段工程与队列</button>
      <button className="btn" onClick={() => {
        // Synthetic UI fixture only; no campaign clock or progression evidence.
        const preview = new Game(); preview.state.ward = 3
        preview.state.research = ['r.pent', 'r.sub', 'r.course.3.1']; preview.state.researchLv['r.course.3.1'] = 1
        replaceGame(preview); useUI.setState({ codexFocus: 'r.course.3.1' }); setPage('research')
      }}>验收：研修奖励预览</button>
      <button className="btn" onClick={() => {
        const preview = new Game(); preview.state.life.reforges = 1
        preview.state.flags['rebuild.u.condense'] = 7; preview.state.res.mana = preview.upgradeBulk('u.condense', 7).cost
        replaceGame(preview); setPage('upgrades')
      }}>验收：准备复原状态</button>
      <button className="btn" onClick={() => game.tick(60)}>推进 60 秒</button>
      <button className="btn" onClick={() => game.tick(1800)}>推进 30 分钟</button>
      <button className="btn" onClick={() => { for (const r of R.research.all()) game.research(r.id) }}>购买就绪研究</button>
      {page === 'album' && <>
        <button className="btn" onClick={() => {
          if (!game.hasResearch('r.itri')) { game.state.res.insight = game.state.res.insight.add(game.researchCost('r.itri').insight); game.research('r.itri') }
          const child = game.createDesign('验收子阵', graduationHex(4))
          for (const work of graduationSamples(Number(child.slice(1)))) {
            if (Object.values(game.state.designs).some(d => d.name === `验收 ${work.slot + 1}`)) continue
            const id = game.createDesign(`验收 ${work.slot + 1}`, work.doc)
            game.notice(game.analysisFor(id)!)
          }
          game.bus.emit('change', undefined)
        }}>准备验收样例</button>
        <button className="btn" onClick={() => {
          // UI-only funding fixture; campaign timing is verified by fresh, unfunded simulation.
          const next = R.research.all().find(r => r.id.startsWith('r.album.') && game.researchReady(r.id))
          if (!next) return
          for (const [id, amount] of Object.entries(game.researchCost(next.id))) game.state.res[id] = game.state.res[id].max(amount)
          game.research(next.id)
        }}>准备下一档验收研究</button>
      </>}
    </nav>
    <output style={{ padding: 12, display: 'block' }}>第 {game.state.ward} 章 · {game.state.life.playTime / 3600} 小时 ·
      经济 v{game.state.economyVersion} · 存档 {game.state.schema} · 归一 {game.state.life.unities} 次 · 法力/秒 {game.rate('mana').toString()} · 玄质/秒 {game.rate('aether').toString()} {error}</output>
    <div style={{ position: 'relative', height: 'calc(100vh - 130px)', minHeight: 600 }}>
      {page === 'stars' ? <Stars /> : page === 'upgrades' ? <Upgrades /> : page === 'research' ? <Codex /> : page === 'projects' ? <Projects onPick={id => { togglePin(game, id); useUI.setState({ codexFocus: id }); setPage('research') }} /> : <Album onResearch={id => { useUI.setState({ codexFocus: id }); setPage('research') }} />}
    </div><Modals /><TipLayer />
  </>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
