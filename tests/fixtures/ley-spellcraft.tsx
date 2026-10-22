import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { SPELLCRAFT_EXAMPLES } from '../../src/content/ley/spellcraft-examples'
import { replaceGame, game, stopLoop, canPlaySave, saveStatus } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { LeyMap } from '../../src/ui/ley/LeyMap'
import { Calculations } from '../../src/ui/codex/Calculations'
import { Codex } from '../../src/ui/codex/Codex'
import { Stars } from '../../src/ui/stars/Stars'
import { openWiki } from '../../src/ui/codex/wikiReference'
import { TipLayer } from '../../src/ui/kit/Tip'
import { Modals } from '../../src/ui/shell/Modals'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

function setup(id = 'combined', full = false, unlock = true) {
  const e = SPELLCRAFT_EXAMPLES.find(e => e.id === id)!, g = new Game()
  g.state.ward = 5; g.state.research.push('r.ley', 'r.ley2')
  if (unlock) g.state.research.push('r.ley.tangent', 'r.ley.orbit', 'r.ley.junction')
  g.state.upgrades['u.slots'] = 10; g.state.upgrades['rw.lines'] = 3
  g.state.seen.push('help.ley.tools'); g.invalidate()
  const design = g.createDesign('阵图', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
  g.setBlueprint({ nodes: e.points.map((p, i) => ({ id: p.id, type: 'sigil', design, x: i * 100, y: 0 })), links: [] })
  g.setLey({ pos: Object.fromEntries(e.points.map(p => [p.id, { x: p.x, y: p.y }])), lines: full ? e.strokes : [] })
  if (!replaceGame(g)) throw new Error('Fixture game replacement failed')
  useUI.getState().setView('ley')
  return e
}
let example = setup()
Object.assign(window, { __leyFixture: () => ({ ley: game.state.ley, analysis: game.ley(), example, presets: game.state.leyPresets, context: game.leyCtx().spellcraft,
  view: useUI.getState().view, playable: canPlaySave(), saveStatus: saveStatus() }) })

function Fixture() {
  useGameChange()
  const view = useUI(s => s.view)
  const [key, setKey] = useState(0), [mobile, setMobile] = useState(false)
  const controls = useRef<HTMLElement>(null), [offset, setOffset] = useState(90)
  useEffect(() => {
    const observer = new ResizeObserver(() => setOffset(controls.current!.getBoundingClientRect().height + 8))
    observer.observe(controls.current!)
    return () => observer.disconnect()
  }, [])
  return <>
    <header ref={controls} className="fixture-controls" style={{ position: 'fixed', inset: '0 0 auto', padding: 6, display: 'flex', flexWrap: 'wrap', gap: 4, zIndex: 900, background: 'var(--bg-0)' }}>
      {SPELLCRAFT_EXAMPLES.map(e => <button className="btn sm" key={e.id} data-fixture-scene={e.id} onClick={() => { example = setup(e.id); setKey(key + 1) }}>{e.id}</button>)}
      <button className="btn sm" data-fixture="full" onClick={() => { example = setup(example.id, true); setKey(key + 1) }}>完整示例</button>
      <button className="btn sm" data-fixture="locked" onClick={() => { example = setup(example.id, false, false); setKey(key + 1) }}>研究前</button>
      <button className="btn sm" data-fixture="mobile" onClick={() => setMobile(!mobile)}>手机</button>
      <button className="btn sm" data-fixture="en" onClick={() => useUI.getState().setSettings({ locale: 'en-US' })}>EN</button>
      <button className="btn sm" data-fixture="zh" onClick={() => useUI.getState().setSettings({ locale: 'zh-CN' })}>中文</button>
      <button className="btn sm" data-fixture="large" onClick={() => { useUI.getState().setSettings({ fontScale: 1.5 }); document.documentElement.style.fontSize = '24px' }}>150%</button>
      <button className="btn sm" data-fixture="wiki" onClick={() => openWiki({ id: 'ley-spellcraft' })}>Wiki</button>
      <button className="btn sm" data-fixture="research" onClick={() => useUI.getState().focusCodex('r.ley.orbit')}>研究</button>
      <button className="btn sm" data-fixture="stars" onClick={() => { useUI.getState().setView('stars'); useUI.setState({ starSky: 'V' }) }}>星图</button>
    </header>
    <div style={{ position: 'fixed', inset: `${offset}px 0 0` }} className={mobile ? 'is-mobile' : ''}>
      {view === 'library' ? <Calculations /> : view === 'codex' ? <Codex /> : view === 'stars' ? <Stars /> : <LeyMap key={key} />}
      <TipLayer />
      <Modals />
    </div>
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); stopLoop() })
