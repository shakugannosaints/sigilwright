import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { Codex } from '../../src/ui/codex/Codex'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { TipLayer } from '../../src/ui/kit/Tip'
import { Modals } from '../../src/ui/shell/Modals'
import { TopBar } from '../../src/ui/shell/TopBar'
import { Stars } from '../../src/ui/stars/Stars'
import { installDeviceWatch, useDevice } from '../../src/ui/kit/device'
import { installLongPress } from '../../src/ui/kit/touch'
import Decimal from 'break_eternity.js'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'

installDeviceWatch(); installLongPress()

// All runtime persistence goes to the HTML harness's memory-only storage.
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
function Fixture() {
  const mobile = useDevice(s => s.mobile)
  const [contact, setContact] = useState('')
  const [touchCheck, setTouchCheck] = useState('')
  const replayTouch = async () => {
    const svg = document.querySelector('[data-studio-layer="geometry"]')!
    const r = svg.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 3
    const event = async (type: string, id = 81, dx = 0, dy = 0) => {
      svg.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', isPrimary: id === 81, button: 0, buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0, clientX: x + dx, clientY: y + dy }))
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    const count = () => useStudio.getState().doc.shapes.length
    const initial = count()
    await event('pointerdown'); await event('pointermove', 81, 30, 15); await event('pointercancel')
    const cancelUnchanged = count() === initial
    await event('pointerdown'); await event('pointerup'); await event('pointerdown'); await event('pointerup')
    const tapsAdded = count() - initial
    await event('pointerdown'); await event('pointerdown', 82, 40); await event('pointercancel', 82)
    await event('pointerdown'); await event('pointermove', 81, 45, 25); await event('pointerup')
    const afterPinch = count()
    await event('pointerdown'); await event('lostpointercapture')
    await event('pointerdown'); await event('pointermove', 81, 0, r.height); await event('pointerup', 81, 0, r.height)
    setTouchCheck(JSON.stringify({ cancelUnchanged, tapsAdded, afterPinch, final: count(), initial }))
  }
  useEffect(() => {
    const observe = (e: PointerEvent) => setContact(`${e.type}:${e.pointerType}:${e.pointerId}`)
    for (const type of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(type, observe as EventListener, true)
    return () => { for (const type of ['pointerdown', 'pointerup', 'pointercancel']) document.removeEventListener(type, observe as EventListener, true) }
  }, [])
  const [page, setPage] = useState('studio'), [nonce, setNonce] = useState(0), [probe, setProbe] = useState('')
  const seed = (input: string) => {
    useDevice.getState().setPref(input.startsWith('mobile-') ? 'mobile' : 'auto')
    const mode = input.replace(/^mobile-/, '')
    const g = new Game()
    if (mode !== 'early' && mode !== 'stars') {
      g.state.ward = 6; g.state.research = R.research.all().map(r => r.id); g.state.upgrades['u.slots'] = 1
      for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
      if (mode === 'studio') g.state.techniques = R.techniques.all().map(t => t.id)
    }
    if (mode === 'found') { g.state.named['named.seed'] = 1; g.state.named['named.c.rings'] = 1 }
    if (mode === 'stars') { g.state.res.stardust = new Decimal(10000); g.state.life.reforges = 1; g.state.run.manaTotal = new Decimal(1e10); g.state.run.time = 100; g.state.run.peakLg = 30; useUI.setState({ starSky: 'I' }) }
    g.invalidate(); replaceGame(g)
    const p = { cx: 1 / 3, cy: 0, R: .45, rot: Math.PI / 2 }
    const id = g.createDesign('精确三等分', addShape(emptyDoc(), 'tri', p).doc)
    useStudio.getState().load(id)
    useUI.setState({ studioDesign: id, studioResume: false })
    useStudio.getState().set({ tool: 'circle', snap: false, guideMode: false })
    if (mode === 'blueprint') {
      const m = g.addNode('merger', 420, 80, undefined, { separate: 0 }), s = g.addNode('splitter', 720, 80)
      if (m && s) { g.setNodeCfg(s, { n: 6 }); g.connect(m, 'out', s, 'in') }
      const other = g.createDesign('火元素', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .9, rot: 0 }).doc)
      const a = g.addNode('sigil', 120, 80, id), b = g.addNode('sigil', 120, 300, other)
      if (a && b && m) { g.connect(a, 'fire', m, 'in'); g.connect(b, 'fire', m, 'in') }
    }
    const nextPage = mode === 'early' || mode === 'found' ? 'codex' : mode === 'blueprint' || mode === 'stars' ? mode : 'studio'
    useUI.setState({ view: nextPage as 'studio' | 'codex' | 'blueprint' | 'stars' })
    setPage(nextPage)
    setNonce(n => n + 1)
  }
  useEffect(() => { seed('studio') }, [])
  useEffect(() => {
    const timer = setInterval(() => setProbe(JSON.stringify({ doc: useStudio.getState().doc, guides: useStudio.getState().doc.shapes.filter(s => s.guide).length, undo: useStudio.getState().undo.length, blueprint: game.state.blueprint, storedFire: game.rate('fire').toString() })), 150)
    return () => clearInterval(timer)
  }, [])
  return <>
    {mobile && <TopBar />}
    <header style={{ padding: 8, flexShrink: 0, display: 'flex', gap: 8 }}>
      <button className="btn sm" onClick={() => seed('studio')}>绘图验收</button>
      <button className="btn sm" onClick={() => seed('early')}>图鉴验收（起步）</button>
      <button className="btn sm" onClick={() => seed('found')}>图鉴验收（完成）</button>
      <button className="btn sm" onClick={() => seed('blueprint')}>蓝图验收</button>
      <button className="btn sm" onClick={() => seed('mobile-studio')}>移动绘图</button>
      <button className="btn sm" onClick={() => seed('mobile-blueprint')}>移动蓝图</button>
      <button className="btn sm" onClick={() => seed('mobile-stars')}>移动星图</button>
      <button className="btn sm" onClick={() => { delete game.state.run.peakLg; game.state.run.peak = 0; game.bus.emit('change', undefined) }}>重铸上升状态</button>
      <button className="btn sm" onClick={replayTouch}>触摸异常回归</button>
    </header>
    <div key={nonce} style={{ position: 'relative', display: 'flex', flex: 1, minHeight: 0 }}>{page === 'studio' ? <Studio /> : page === 'codex' ? <Codex /> : page === 'stars' ? <Stars /> : <Blueprint />}</div>
    <pre data-testid="feature-state" hidden>{probe}</pre><pre data-testid="contact-state" hidden>{contact}</pre><pre data-testid="touch-check" hidden>{touchCheck}</pre><TipLayer /><Modals />
  </>
}
createRoot(document.getElementById('root')!).render(<div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}><Fixture /></div>)
