import '../../src/content'
import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { deserialize, serialize } from '../../src/core/save/save'
import { setLocale } from '../../src/i18n'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { Studio } from '../../src/ui/studio/Studio'
import { Modals } from '../../src/ui/shell/Modals'
import { Toasts } from '../../src/ui/shell/Toasts'
import { TipLayer } from '../../src/ui/kit/Tip'
import { ContextMenuHost } from '../../src/ui/kit/ContextMenu'
import { installDeviceWatch, useDevice } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'

installDeviceWatch()
const g = new Game()
g.state.ward = 3; g.state.research = ['r.sub']; g.state.upgrades['u.slots'] = 8
const folder = g.createDesignFolder('旧稿归档')
const fire = g.createDesign('焰心 · 初稿', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
const earth = g.createDesign('磐石 · 试作', addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
const amp = g.createDesign('双环 · 引线研究', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc)
g.moveDesign(fire, folder); g.moveDesign(earth, folder); g.moveDesign(amp, folder)
let parentDoc = addShape(emptyDoc(), 'sub', { did: Number(fire.slice(1)), cx: -.3, cy: 0, r: .25, rot: 0 }).doc
parentDoc = addShape(parentDoc, 'sub', { did: Number(earth.slice(1)), cx: .3, cy: 0, r: .25, rot: 0 }).doc
g.createDesign('双核母阵 · 正在使用', parentDoc)
for (let i = 1; i <= 9; i++) g.createDesign(`构图手稿 · ${String(i).padStart(2, '0')}`, addShape(emptyDoc(), i % 2 ? 'tri' : 'circle', { cx: 0, cy: 0, R: .3 + i * .03, r: .3 + i * .03, rot: i * .2 }).doc)
g.state.blueprint.nodes[0].x = 360
g.state.blueprint.nodes.push({ id: 'old-fire', type: 'sigil', design: fire, x: 40, y: 0 }, { id: 'old-earth', type: 'sigil', design: earth, x: 40, y: 200 })
g.state.blueprint.links.push({ id: 'fire-link', from: 'old-fire', fromPort: 'fire', to: 'n1', toPort: 'in' })
g.invalidate()
replaceGame(g)
useUI.setState(s => ({ view: 'blueprint', settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false, music: 0, sfx: 0 } }))

function Fixture() {
  useGameChange(true)
  const view = useUI(s => s.view), mobile = useDevice(s => s.mobile)
  return <main className={mobile ? 'is-mobile' : ''} style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
    <header style={{ display: 'flex', gap: 8, padding: 8, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--line)' }}>
      <span className="serif">阵图库 · 多选验收</span>
      <button className="btn sm" onClick={() => { replaceGame(new Game(deserialize(serialize(game.state)))); useUI.setState({ view: 'blueprint' }) }}>重载存档</button>
      <button className="btn sm" onClick={() => { setLocale('en-US'); useUI.getState().setSettings({ locale: 'en-US' }) }}>English</button>
      <button className="btn sm" onClick={() => { setLocale('zh-CN'); useUI.getState().setSettings({ locale: 'zh-CN' }) }}>中文</button>
      {view === 'studio' && <button className="btn sm" onClick={() => useUI.setState({ view: 'blueprint' })}>返回蓝图</button>}
      <output data-testid="selection-state" className="mono" style={{ color: 'var(--text-2)' }}>阵图 {game.state.designOrder.length} · 节点 {game.state.blueprint.nodes.length} · 连线 {game.state.blueprint.links.length}</output>
    </header>
    <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>{view === 'studio' ? <Studio /> : <Blueprint />}</div>
    <Modals /><TipLayer /><ContextMenuHost /><Toasts />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
