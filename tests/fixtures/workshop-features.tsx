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
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'

// All runtime persistence goes to the HTML harness's memory-only storage.
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
function Fixture() {
  const [page, setPage] = useState('studio'), [nonce, setNonce] = useState(0), [probe, setProbe] = useState('')
  const seed = (mode: string) => {
    const g = new Game()
    if (mode !== 'early') {
      g.state.ward = 6; g.state.research = R.research.all().map(r => r.id); g.state.upgrades['u.slots'] = 1
      for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
      if (mode === 'studio') g.state.techniques = R.techniques.all().map(t => t.id)
    }
    if (mode === 'found') { g.state.named['named.seed'] = 1; g.state.named['named.c.rings'] = 1 }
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
    setPage(mode === 'early' || mode === 'found' ? 'codex' : mode === 'blueprint' ? 'blueprint' : 'studio')
    setNonce(n => n + 1)
  }
  useEffect(() => { seed('studio') }, [])
  useEffect(() => {
    const timer = setInterval(() => setProbe(JSON.stringify({ doc: useStudio.getState().doc, guides: useStudio.getState().doc.shapes.filter(s => s.guide).length, undo: useStudio.getState().undo.length, blueprint: game.state.blueprint, storedFire: game.rate('fire').toString() })), 150)
    return () => clearInterval(timer)
  }, [])
  return <>
    <header style={{ padding: 8, flexShrink: 0, display: 'flex', gap: 8 }}>
      <button className="btn sm" onClick={() => seed('studio')}>绘图验收</button>
      <button className="btn sm" onClick={() => seed('early')}>图鉴验收（起步）</button>
      <button className="btn sm" onClick={() => seed('found')}>图鉴验收（完成）</button>
      <button className="btn sm" onClick={() => seed('blueprint')}>蓝图验收</button>
    </header>
    <div key={nonce} style={{ position: 'relative', display: 'flex', flex: 1, minHeight: 0 }}>{page === 'studio' ? <Studio /> : page === 'codex' ? <Codex /> : <Blueprint />}</div>
    <pre data-testid="feature-state" hidden>{probe}</pre><TipLayer /><Modals />
  </>
}
createRoot(document.getElementById('root')!).render(<div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}><Fixture /></div>)
