import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { App } from '../../src/ui/App'
import { activeSaveSlot, applyOffline, game, saveNow, saveSlotInfos, stopLoop } from '../../src/ui/runtime'
import { useGameChange, useSaveSlotsChange, useTicker, useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { saveCurrent } from '../../src/ui/studio/Studio'
import { useState } from 'react'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, music: 0, sfx: 0 } }))
const tri = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc
function Fixture() {
  useGameChange(); useSaveSlotsChange(); useTicker(2)
  const [offline, setOffline] = useState<unknown>()
  const seed = (amp: boolean) => {
    game.recordAction('test-tool', { tool: 'sidebar-fixture' })
    game.removeNodes(game.state.blueprint.nodes.filter(n => n.type === 'sigil').map(n => n.id))
    game.state.ward = 5
    game.state.research = ['r.square', 'r.ley', 'r.amplifier', 'r.ins', 'r.ins2', 'r.ins3', 'r.ins4', 'r.symcap']
    game.state.upgrades = { ...game.state.upgrades, 'u.capacity': 4, 'u.slots': 3, 'rw.lens': 1 }
    game.state.stars = ['s.k1', 's.k2']
    for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
    game.invalidate()
    const doc = amp ? addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.6 }).doc : { ...addShape(tri(), 'circle', { cx: 0, cy: 0, r: 0.3 }).doc, ins: { text: 'ABCABCABC' } }
    const did = game.createDesign(amp ? '增幅明细' : '铭文内切', doc)
    const first = game.addNode('sigil', 0, 0, did)!, second = game.addNode('sigil', 100, 0, did)!
    game.setLey({ pos: { [first]: { x: -0.5, y: 0 }, [second]: { x: 0, y: 0 }, n1: { x: 0.5, y: 0 } }, lines: [{ id: 'fixture-ley', a: { x: -0.5, y: 0 }, b: { x: 0.5, y: 0 } }] })
    useUI.getState().openStudio(did)
    saveNow()
  }
  return <>
    <div style={{ position: 'absolute', inset: '82px 0 0' }}><App /></div>
    <aside style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 500, padding: '7px 12px', background: '#0a101b', fontSize: 11 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className="btn ghost sm" onClick={() => { useStudio.getState().commit(tri()); useStudio.getState().set({ name: '速通阵图' }); useUI.getState().resumeStudio() }}>放入完整草稿</button>
        <button className="btn ghost sm" onClick={() => saveCurrent()}>保存成品</button>
        <button className="btn ghost sm" onClick={() => { game.recordAction('test-tool', { tool: 'purchase-fixture' }); game.state.res.mana = new Decimal('1e100'); game.invalidate() }}>准备购买资源</button>
        <button className="btn ghost sm" onClick={() => game.buyUpgradeN('u.ink', 10)}>批量购买十级</button>
        <button className="btn ghost sm" onClick={() => { for (let i = 0; i < 25; i++) game.buyUpgrade('u.ink') }}>增加二十五步</button>
        <button className="btn ghost sm" onClick={() => { game.state.lastSeen = Date.now() - 3600000; const before = { time: game.state.speedrun?.elapsed, mana: game.state.res.mana.toString(), steps: game.state.speedrun?.steps.length }; const report = applyOffline(); setOffline({ before, after: { time: game.state.speedrun?.elapsed, mana: game.state.res.mana.toString(), steps: game.state.speedrun?.steps.length }, report }) }}>离线一小时检查</button>
        <button className="btn ghost sm" onClick={() => seed(false)}>产出加成实例</button>
        <button className="btn ghost sm" onClick={() => seed(true)}>增幅加成实例</button>
      </div>
      <output data-testid="speedrun-snapshot" style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{JSON.stringify({ active: activeSaveSlot(), speedrun: !!game.state.speedrun, elapsed: game.state.speedrun?.elapsed, steps: game.state.speedrun?.steps.length, actions: game.state.speedrun?.steps.map(s => s.actions.map(a => a.type)), slots: saveSlotInfos().map(s => ({ id: s.id, speedrun: !!s.speedrun, steps: s.speedrun?.steps })), offline })}</output>
    </aside>
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); stopLoop() })
