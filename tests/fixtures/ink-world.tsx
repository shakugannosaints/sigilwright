import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { exportSave, importSave } from '../../src/core/save/save'
import { albumCommission, enshrine } from '../../src/content/economy/chapter6'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { N0_STUDIES } from '../../src/core/ink/progression'
import { pigmentTotals } from '../../src/core/ink/pigment'
import { App } from '../../src/ui/App'
import { game, initializeSaves, replaceGame, stopLoop } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// All state and persistence are memory-only. Buttons skip waiting, not transactions or gates.
let finalWork = '', loop = '', supplyFire = ''
function prepareSupply() {
  prepare()
  for (const [currency, amount] of Object.entries(albumCommission(game, 6, 3))) game.state.res[currency] = amount
  enshrine(game, finalWork, 6, 3)
  for (const id of Object.keys(game.state.res)) if (!id.startsWith('ink.')) game.state.res[id] = new Decimal('1e210')
  for (const id of N0_STUDIES) if (!game.research(id)) throw Error(`Boundary study failed: ${id}`)
  const local = game.state.designs[loop].doc
  game.saveDesign(loop, addShape(local, 'sub', { did: Number(loop.slice(1)), cx: 0, cy: 0, r: .3, rot: 0 }).doc)
  if (!game.state.res['ink.raw'].eq(1)) throw Error('Starter ink was not granted exactly once')
  game.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  // Isolated device UI fixture, not a pacing run. Pay the new mixer ink bill
  // from explicit fixture stock; it is exhausted before the starter-ink check.
  for (const id of Object.keys(game.state.res)) if (!id.startsWith('ink.')) game.state.res[id] = new Decimal('1e500')
  for (const id of ['fire', 'earth', 'water', 'wind']) game.state.res[`ink.${id}`] = new Decimal(10)
  game.state.ward = 2; game.invalidate()
  for (const id of ['r.square', 'r.hex', 'r.splitter', 'r.amplifier', 'r.fusion', 'r.ink.foundation', 'r.ink.fire', 'r.ink.earth', 'r.ink.water', 'r.ink.wind', 'r.ink.mixer'])
    if (!game.research(id)) throw Error(`Supply fixture study failed: ${id}`)
  game.buyUpgradeN('u.slots', 1)
  const source = game.state.blueprint.nodes.find(n => n.type === 'ink-source')!
  game.setBlueprint({ nodes: [{ ...source, x: 760, y: 0 }], links: [] })
  supplyFire = game.createDesign('供给·炎阵', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  const waterDesign = game.createDesign('供给·潮阵', addShape(emptyDoc(), 'hex', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  const generator = (design: string, y: number) => {
    const id = game.addNode('sigil', 80, y, design)!
    game.setNodeCfg(id, { combined: 1 }); return id
  }
  const fire = generator(supplyFire, 80), water = generator(waterDesign, 500)
  const split = (from: string, y: number) => {
    const id = game.addNode('splitter', 390, y)!
    game.setNodeCfg(id, { n: 3 }); game.connect(from, 'out', id, 'in'); return id
  }
  const fs = split(fire, 80), ws = split(water, 500)
  const fd = game.addNode('ink-dyer', 760, 320)!, wd = game.addNode('ink-dyer', 1060, 320)!
  game.setNodeCfg(fd, { color: 0, auto: 1 }); game.setNodeCfg(wd, { color: 2, auto: 1 })
  const fusion = game.addNode('fusion', 390, 860)!, mixer = game.addNode('ink-mixer', 760, 800)!
  game.setNodeCfg(mixer, { color: 4, auto: 1 })
  for (const [from, dyer] of [[fs, fd], [ws, wd]]) {
    game.connect(from, 'o1', source.id, 'in'); game.connect(from, 'o2', dyer, 'in'); game.connect(from, 'o3', fusion, 'in')
  }
  game.connect(fusion, 'out', mixer, 'in')
  useUI.setState({ view: 'blueprint', modal: null, toasts: [] })
  stopLoop()
}
function prepare() {
  const g = new Game()
  g.state.flags.started = 1; g.state.flags.altar = 1; g.state.ward = 6
  g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'ink' && r.branch !== 'boundary').map(r => r.id)
  for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.state.techniques = R.techniques.all().map(t => t.id)
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  g.invalidate()
  const child = g.createDesign('毕业基础阵', graduationHex())
  for (const work of graduationSamples(Number(child.slice(1)))) {
    const id = g.createDesign(work.name, work.doc), stage = work.slot === 6 ? 2 : 3
    for (const [currency, amount] of Object.entries(albumCommission(g, work.slot, stage))) g.state.res[currency] = amount
    if (!enshrine(g, id, work.slot, stage)) throw new Error(`Fixture graduation failed: ${work.name}`)
    if (work.slot === 6) finalWork = id
  }
  for (const [currency, amount] of Object.entries(albumCommission(g, 6, 3))) g.state.res[currency] = amount
  loop = g.createDesign('回环探索', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  replaceGame(g)
  useUI.setState({ view: 'album', modal: null, toasts: [], studioResume: false })
}
useUI.setState(s => ({ settings: { ...s.settings, music: 0, sfx: 0, geometrySound: false, guide: false, numberFormat: 'scientific', perf: 'saver', promptKindChange: false } }))
await initializeSaves()
prepare()
function Controls() {
  const [probe, setProbe] = useState('')
  useEffect(() => {
    const update = () => {
      const st = useStudio.getState()
      setProbe(JSON.stringify({ graduated: !!game.state.flags.ending, n0: !!game.state.inkWorld,
        boundary: N0_STUDIES.filter(id => game.hasResearch(id)), studies: game.state.research.filter(id => id.startsWith('r.ink.')),
        raw: game.state.res['ink.raw'].toNumber(), fireInk: game.state.res['ink.fire'].toNumber(), waterInk: game.state.res['ink.water'].toNumber(),
        nodes: game.state.blueprint.nodes.map(n => n.type), devices: [...game.productionFor().devices].map(([id, d]) => ({ id,
          feed: d.feed.toString(), capacity: d.capacity.mul(60).toString(), rate: d.rate.mul(60).toString(), limitedBy: d.limitedBy })),
        fireRate: game.rate('ink.fire').toString(), steamInk: game.state.res['ink.steam'].toString(),
        savedPigment: pigmentTotals(game.state.designs[loop]?.doc ?? emptyDoc()),
        draftPigment: pigmentTotals(st.doc), draftBill: game.inkEditBill(game.state.designs[st.designId ?? '']?.doc ?? emptyDoc(), st.doc),
        rawRate: game.rate('ink.raw').toNumber(), tool: st.tool, selection: st.selection,
      }))
    }
    update(); const timer = setInterval(update, 150); return () => clearInterval(timer)
  }, [])
  return <><div className="fixture-buttons">
    <button className="btn sm" onClick={prepare}>重置验收</button>
    <button className="btn sm" onClick={prepareSupply}>进入供给验收</button>
    <button className="btn sm" disabled={!supplyFire} onClick={() => {
      let doc = game.state.designs[supplyFire].doc
      for (let i = 0; i < 6; i++) doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .85, rot: i * Math.PI / 18 }).doc
      doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .9 }).doc
      game.saveDesign(supplyFire, doc)
    }}>优化供给炎阵</button>
    <button className="btn sm" onClick={() => {
      for (const [currency, amount] of Object.entries(albumCommission(game, 6, 3))) game.state.res[currency] = amount
      enshrine(game, finalWork, 6, 3)
    }}>提交最后毕业课题</button>
    <button className="btn sm" onClick={() => {
      for (const id of Object.keys(game.state.res)) if (!id.startsWith('ink.')) game.state.res[id] = new Decimal(game.state.inkWorld ? '1e30' : '1e210')
      game.invalidate('flow')
    }}>补足普通材料</button>
    <button className="btn sm" onClick={() => useUI.getState().openStudio(loop)}>编辑回环探索</button>
    <button className="btn sm" onClick={() => game.simulate(60)}>推进60秒</button>
    <button className="btn sm" onClick={() => { replaceGame(new Game(importSave(exportSave(game.state)))); useUI.setState({ modal: null, view: 'blueprint' }) }}>重读内存存档</button>
    <button className="btn sm" onClick={() => useUI.getState().setSettings({ locale: useUI.getState().settings.locale === 'zh-CN' ? 'en-US' : 'zh-CN' })}>切换语言</button>
    <button className="btn sm" onClick={() => useUI.getState().setSettings({ fontScale: useUI.getState().settings.fontScale === 1 ? 1.5 : 1 })}>切换大字体</button>
  </div><output data-testid="ink-state">{probe}</output></>
}
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;flex-wrap:wrap}[data-testid="ink-state"]{display:block;font:10px monospace;white-space:nowrap;overflow:hidden}'
document.head.append(style)
style.textContent += '@media(max-width:640px){.fixture-buttons{flex-wrap:nowrap;overflow-x:auto}.fixture-buttons>.btn{flex:none}}'
// Keep QA on this fixture's actual live bindings when Vite timestamps imports.
Object.defineProperty(window, 'inkSupplyFixture', { configurable: true, value: {
  get game() { return game }, ui: useUI, Game, exportSave, importSave,
} })
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
