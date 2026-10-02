import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import Decimal from 'break_eternity.js'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { deserialize } from '../../src/core/save/save'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { game, replaceGame, saveNow } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { LeyMap } from '../../src/ui/ley/LeyMap'
import { Album } from '../../src/ui/album/Album'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { Codex } from '../../src/ui/codex/Codex'
import { ReleaseNotes } from '../../src/ui/title/ReleaseNotes'
import { TipLayer } from '../../src/ui/kit/Tip'
import checkpoint from './sim/ch6_220h.txt?raw'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/materials.css'

const seeded = new Game(deserialize(checkpoint))
seeded.state.album = []
delete seeded.state.flags.ending
seeded.state.ward = 6; seeded.state.life.sealTotal = new Decimal(1000)
for (const r of R.rules.all()) seeded.state.rules[r.id] = 'mastered'
if (!seeded.state.research.includes('r.d.vesica')) seeded.state.research.push('r.d.vesica')
seeded.state.researchLv['r.d.vesica'] = Math.max(2, seeded.state.researchLv['r.d.vesica'] ?? 0)
seeded.invalidate()
replaceGame(seeded)
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
const child = game.createDesign('校准基础子阵', graduationHex())
const works = graduationSamples(Number(child.slice(1))).map(w => game.createDesign(w.name, w.doc))
const casual = game.createDesign('随手三角形', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc)
const ampDesign = game.createDesign('分元素测试增幅阵', addShape(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc, 'circle', { cx: 0, cy: 0, r: .7 }).doc)
const mixedDesign = game.createDesign('火水输入阵', addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc, 'hex', { cx: 0, cy: 0, R: .35, rot: 0 }).doc)
const denseDesign = game.createDesign('复杂缩略图', graduationHex(6, .9, 1 / Math.SQRT2))

function leyScenario() {
  const coords = [[-.45,.36],[0,.32],[.28,.3],[-.45,-.06],[0,-.06],[.28,-.06],[-.45,-.23],[0,-.23],[.28,-.23],[0,.71],[.32,.65]]
  game.setBlueprint({ nodes: coords.map((_, i) => ({ id: 'scenario' + i, type: i < 9 ? 'sigil' : i === 9 ? 'splitter' : 'altar',
    design: i < 9 ? i % 2 ? works[1] : denseDesign : undefined, x: 0, y: 0 })), links: [] })
  game.setLey({ pos: Object.fromEntries(coords.map(([x, y], i) => ['scenario' + i, { x, y }])), lines: [
    ...[-.45, 0, .28].map((x, i) => ({ id: 'vertical' + i, a: { x, y: -.8 }, b: { x, y: .8 } })),
    ...[-.06, -.23].map((y, i) => ({ id: 'horizontal' + i, a: { x: -.8, y }, b: { x: .8, y } })),
  ] })
}
function ampScenario() {
  game.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', design: mixedDesign, x: 80, y: 180 },
    { id: 'amp', type: 'sigil', design: ampDesign, cfg: { separate: 1 }, x: 380, y: 110 },
    { id: 'sink', type: 'condenser', x: 750, y: 210 }], links: [] })
  game.connect('source', 'fire', 'amp', 'in'); game.connect('source', 'water', 'amp', 'in')
}
leyScenario(); saveNow()

function Fixture() {
  useGameChange()
  const [view, setView] = useState('ley')
  const [generation, setGeneration] = useState(0)
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {['ley','album','amp','codex','release'].map(v => <button key={v} className="btn sm" onClick={() => { if (v === 'amp') ampScenario(); setView(v) }}>{v}</button>)}
      <button className="btn sm" onClick={() => { saveNow(); replaceGame(new Game(deserialize(localStorage.getItem('sigilwright.save.v1')!))); setGeneration(n => n + 1) }}>模拟读档</button>
      <button className="btn sm" onClick={() => game.setLey({ ...game.state.ley, lines: [] })}>清空地脉</button>
      <button className="btn sm" onClick={() => { game.removeNodes(['scenario1']); const id = game.addNode('condenser', 0, 0)!; game.setLey({ ...game.state.ley, pos: { ...game.state.ley.pos, [id]: { x: .5, y: .5 } } }) }}>更换一个节点</button>
      <button className="btn sm" onClick={() => { game.state.named['named.gauss'] = Date.now(); game.invalidate() }}>完成隐藏图形</button>
      <output data-testid="state" style={{ fontSize: 11 }}>{JSON.stringify({ presets: game.state.leyPresets.length, lines: game.state.ley.lines.length,
        slots: game.state.album.map(e => e.slot), ending: Boolean(game.state.flags.ending), modes: game.state.blueprint.nodes.filter(n => n.cfg).map(n => n.cfg), candidate: casual })}</output>
    </header>
    <div key={generation} style={{ position: 'relative', flex: 1, minHeight: 0 }}>
      {view === 'ley' ? <LeyMap /> : view === 'album' ? <Album /> : view === 'amp' ? <Blueprint /> : view === 'codex' ? <Codex /> : <ReleaseNotes />}
    </div><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
