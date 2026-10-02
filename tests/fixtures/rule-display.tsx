import { createRoot } from 'react-dom/client'
import '../../src/content'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Codex } from '../../src/ui/codex/Codex'
import { Studio } from '../../src/ui/studio/Studio'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

const seeded = new Game()
seeded.state.ward = 4
seeded.state.research = ['r.square', 'r.ins', 'r.ins2', 'r.ins3', 'r.ins4']
for (const rule of R.rules.all()) seeded.state.rules[rule.id] = 'mastered'
seeded.state.rules['dv.confluence'] = 'unknown'
replaceGame(seeded)
useUI.setState(s => ({ view: 'codex', codexFocus: 'dv.confluence', settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, music: 0, sfx: 0 } }))

let lens = emptyDoc()
lens = addShape(lens, 'circle', { cx: -0.25, cy: 0, r: 0.5 }).doc
lens = addShape(lens, 'circle', { cx: 0.25, cy: 0, r: 0.5 }).doc
lens = addShape(lens, 'tri', { cx: -0.45, cy: 0, R: 0.18, rot: Math.PI / 2 }).doc
lens = addShape(lens, 'square', { cx: 0.45, cy: 0, R: 0.18, rot: Math.PI / 2 }).doc
const triangle = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc
const open = (name: string, doc: SigilDoc) => useUI.getState().openStudio(game.createDesign(name, doc))

function Fixture() {
  useGameChange()
  const view = useUI(s => s.view)
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 10 }}>
      <button className="btn sm" onClick={() => { game.state.rules['dv.confluence'] = 'unknown'; game.invalidate(); useUI.getState().focusCodex('dv.confluence') }}>查看未发现交融</button>
      <button className="btn sm" onClick={() => game.notice(game.analyzeDoc(lens))}>发现交融</button>
      <button className="btn sm" onClick={() => open('交融测试', lens)}>绘制交融</button>
      {['DEF', 'DEDEDE', 'DED', 'DEEF'].map(text => <button key={text} className="btn sm" onClick={() => open(`铭文 ${text}`, { ...triangle, ins: { text } })}>铭文 {text}</button>)}
      <button className="btn sm" onClick={() => useUI.getState().setModal({ kind: 'settings' })}>打开统计</button>
      <output data-testid="rule-snapshot" style={{ fontSize: 11 }}>{JSON.stringify({
        registered: R.rules.all().length, playerRules: R.rules.all().filter(r => r.id !== 'ld.settle').length,
        masteredRaw: Object.values(game.state.rules).filter(s => s === 'mastered').length,
        confluence: game.state.rules['dv.confluence'], magma: game.analyzeDoc(lens).output.magma,
      })}</output>
    </header>
    <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>{view === 'codex' ? <Codex /> : <Studio />}</div>
    <Modals /><TipLayer />
  </main>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
