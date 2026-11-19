import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { useDevice } from '../../src/ui/kit/device'
import { openSheet } from '../../src/ui/kit/MobileSheet'
import { Codex } from '../../src/ui/codex/Codex'
import { BottomNav, TopBar } from '../../src/ui/shell/TopBar'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const seeded = new Game()
seeded.state.ward = 2
seeded.state.flags.started = 1
seeded.state.research = ['r.square', 'r.hex', 'r.segment', 'r.ray', 'r.splitter']
for (const rule of R.rules.all()) seeded.state.rules[rule.id] = 'mastered'
for (const res of ['mana', 'insight', 'wind']) seeded.state.res[res] = new Decimal(1e8)
replaceGame(seeded)
useUI.setState(s => ({ view: 'codex', codexFocus: 'r.d.lead', settings: { ...s.settings, guide: false, reduceMotion: !new URLSearchParams(location.search).has('motion'), geometrySound: false, music: 0, sfx: 0, uiScale: 1 } }))

const cases = [
  { label: '竖屏 390×640', w: 390, h: 640, mobile: true },
  { label: '小屏 320×568', w: 320, h: 568, mobile: true },
  { label: '横屏 844×390', w: 844, h: 390, mobile: true },
  { label: '桌面 1000×640', w: 1000, h: 640, mobile: false },
]
function Fixture() {
  useGameChange()
  const [index, setIndex] = useState(0)
  const mobile = useDevice(s => s.mobile)
  const size = cases[index]
  useEffect(() => {
    // Exercise the real phone/landscape styles at fixed container dimensions in the in-app browser.
    useDevice.setState({ pref: size.mobile ? 'mobile' : 'desktop', mobile: size.mobile, touch: size.mobile, landscape: size.w > size.h })
    const html = document.documentElement
    html.classList.toggle('is-mobile', size.mobile)
    html.classList.toggle('is-touch', size.mobile)
    html.classList.toggle('is-landscape', size.mobile && size.w > size.h)
    html.style.setProperty('--safe-b', size.mobile ? '24px' : '0px')
  }, [size])
  const focus = (id: string) => { useUI.getState().focusCodex(id); openSheet('codex') }
  return <>
    <style>{`html, body { overflow: auto; height: auto; min-height: 100%; } .fixture-tools { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; } .fixture-phone { margin: 0 8px; position: relative; border: 1px solid var(--line); } .fixture-phone .app-root { width: 100%; height: 100%; }`}</style>
    <header className="fixture-tools">
      {cases.map((c, i) => <button className="btn sm" key={c.label} onClick={() => setIndex(i)}>{c.label}</button>)}
      <button className="btn sm" onClick={() => focus('r.d.lead')}>引线精研详情</button>
      <button className="btn sm" onClick={() => focus('gl.lead')}>查看引线条目</button>
      <button className="btn sm" onClick={() => focus('r.amplifier')}>增幅阵研究详情</button>
      <button className="btn sm" onClick={() => { game.state.res.wind = new Decimal(0); game.invalidate() }}>资源不足</button>
      <button className="btn sm" onClick={() => { game.state.res.wind = new Decimal(1e8); game.invalidate() }}>恢复资源</button>
      <button className="btn sm" onClick={() => { if (!game.state.research.includes('r.d.lead')) game.state.research.push('r.d.lead'); game.state.researchLv['r.d.lead'] = 6; game.invalidate(); focus('r.d.lead') }}>满级详情</button>
      <button className="btn sm" onClick={() => { document.querySelector('.cx-d-content')?.scrollTo({ top: 100000 }) }}>介绍滚到底</button>
    </header>
    <div className="fixture-phone" data-testid="codex-frame" style={{ width: size.w, height: size.h }}>
      <div className="app-root view-codex"><TopBar /><main className="app-main"><Codex /></main>{mobile && <BottomNav />}</div>
    </div>
    <output data-testid="codex-mobile-snapshot">{JSON.stringify({ case: size.label, level: game.researchLevel('r.d.lead'), pin: game.state.pin, wind: game.state.res.wind.toString(), insight: game.state.res.insight.toString() })}</output>
    <TipLayer />
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
