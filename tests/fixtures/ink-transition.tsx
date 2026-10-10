import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape, sameDoc } from '../../src/core/sigil/ops'
import type { SigilDoc } from '../../src/core/sigil/types'
import { graduationHex } from '../../src/content/testing/graduationPresets'
import { App } from '../../src/ui/App'
import { game, initializeSaves, replaceGame, saveNow, enterPreparedGame, needsPreparedGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { saveCurrent } from '../../src/ui/studio/Studio'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const query = new URLSearchParams(location.search)
let loop = '', finite = '', readyDoc: SigilDoc | undefined
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
async function prepare() {
  if (needsPreparedGame() && !await enterPreparedGame()) throw new Error('Demo save preparation failed')
  const g = new Game()
  g.state.flags.started = 1; g.state.flags.ending = 1; g.state.ward = 6
  g.state.upgrades['u.capacity'] = 30
  g.state.research = R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink').map(r => r.id)
  for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  for (const id of Object.keys(g.state.res)) if (!id.startsWith('ink.')) g.state.res[id] = new Decimal('1e300')
  g.invalidate()
  finite = g.createDesign('保留作品 · 星轮', graduationHex(4))
  let doc = graduationHex(2, .37, .5, Math.PI / 6)
  doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .96 }).doc
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 3
    doc = addShape(doc, 'sub', { did: +finite.slice(1), cx: .65 * Math.cos(angle), cy: .65 * Math.sin(angle), r: .245, rot: angle }).doc
  }
  loop = g.createDesign('无尽回环 · 六瓣星轮', doc)
  readyDoc = addShape(doc, 'sub', { did: +loop.slice(1), cx: 0, cy: 0, r: .34, rot: Math.PI / 6 }).doc
  const generator = g.addNode('sigil', 80, 160, finite, { combined: 1 })!
  g.connect(generator, 'out', 'n1', 'in')
  if (!replaceGame(g)) throw new Error('Demo reset was busy')
  useUI.setState({ modal: null, toasts: [] })
  useUI.getState().openStudio(loop)
  saveNow()
}
async function trigger() {
  if (!readyDoc || game.state.inkWorld || useUI.getState().inkTransition) return
  useStudio.getState().commit(readyDoc)
  for (let i = 0; i < 300; i++) {
    const state = useStudio.getState()
    if (state.solveReady && sameDoc(state.doc, readyDoc) && game.draftAnalysis(state.doc, state.designId)) {
      saveCurrent({ confirmed: true })
      if (!game.state.inkWorld) throw new Error('The solved native save did not enter ℵ₀')
      return
    }
    await sleep(100)
  }
  throw new Error('Recursive draft solve timed out')
}
function snapshot() {
  return { view: useUI.getState().view, modal: useUI.getState().modal?.kind, transition: useUI.getState().inkTransition,
    nodes: game.state.blueprint.nodes.map(n => n.type), research: game.state.research.length,
    source: game.state.inkWorld?.sourceId, raw: game.state.res['ink.raw'].toString(), pending: game.state.flags['ink.entryPending'],
    time: game.state.life.playTime, wallet: Object.fromEntries(Object.entries(game.state.res).map(([k, v]) => [k, v.toString()])) }
}
function restoreSource() {
  const id = finite || game.state.designOrder.find(d => d !== game.state.inkWorld?.sourceId)!
  const node = game.addNode('sigil', -160, 220, id, { combined: 1 })!
  if (!game.connect(node, 'out', 'n1', 'in')) throw new Error('Retained ordinary source failed to connect')
  return game.rate('mana').toString()
}
await initializeSaves()
useUI.getState().setSettings({ guide: false, music: .35, sfx: .5, geometrySound: false, promptKindChange: false,
  reduceMotion: query.has('reduced'), perf: 'full', performanceWarnings: false, locale: query.has('english') ? 'en-US' : 'zh-CN' })
if (game.state.inkWorld) {
  if (needsPreparedGame() && !await enterPreparedGame()) throw new Error('Demo arrival recovery failed')
  useUI.setState({ view: 'blueprint' })
}
else await prepare()
Object.assign(window, { inkTransitionFixture: { ui: useUI, studio: useStudio, prepare, trigger, snapshot, restoreSource } })
const root = createRoot(document.getElementById('root')!)
root.render(<App />)
function DemoControls() {
  const active = useUI(s => s.inkTransition), arrived = useUI(s => s.modal?.kind === 'ink-entry')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const play = async () => {
    setBusy(true); setError('')
    try { await prepare(); await sleep(250); await trigger() } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  useEffect(() => { if (query.has('autoplay') && !game.state.inkWorld) void play() }, [])
  if (active || arrived) return null
  return <div style={{ position: 'fixed', right: 18, bottom: 68, zIndex: 90, maxWidth: 250, padding: '9px 12px', border: '1px solid #746747', borderRadius: 6, background: '#101521ed', fontSize: 12 }}>
    <div style={{ color: '#a49a83', marginBottom: 6 }}>隔离演示 · 不读取玩家存档</div>
    <button className="btn sm" disabled={busy} onClick={() => void play()}>{busy ? '阵图解算中…' : '播放突破演出'}</button>
    {error && <p role="alert">{error}</p>}
  </div>
}
const controls = createRoot(document.getElementById('demo-controls')!)
controls.render(<DemoControls />)
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); controls.unmount() })
