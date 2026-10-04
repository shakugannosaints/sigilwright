import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { deserialize, serialize } from '../../src/core/save/save'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Library } from '../../src/ui/blueprint/panels'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import { ContextMenuHost } from '../../src/ui/kit/ContextMenu'
import { installDeviceWatch } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'

installDeviceWatch()
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
const g = new Game()
const leaf = g.createDesign('基础圆', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc)
const middle = g.createDesign('中层子阵', addShape(emptyDoc(), 'sub', { did: Number(leaf.slice(1)), cx: 0, cy: 0, r: .5, rot: 0 }).doc)
const root = g.createDesign('六芒阵套组主阵', addShape(emptyDoc(), 'sub', { did: Number(middle.slice(1)), cx: 0, cy: 0, r: .5, rot: .3 }).doc)
const folder = g.createDesignFolder('六芒阵套组'); g.moveDesign(root, folder)
g.createDesign('未分类圆', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc)
replaceGame(g)

function Fixture() {
  useGameChange()
  return <main style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 12, height: '100dvh', overflow: 'auto' }}>
    <style>{`.bp-library { position: relative; left: auto; top: auto; bottom: auto; width: 100%; height: 100%; }`}</style>
    <div style={{ display: 'flex', width: 'min(330px, 100%)', height: 'min(770px, 95dvh)' }}><Library onPlace={id => game.addNode('sigil', 0, 0, id)} /></div>
    <section style={{ flex: 1, minWidth: 230, padding: 12 }}>
      <h2>文件夹与嵌套分享验收</h2><p>此页使用内存存档，可自由测试。</p>
      <button className="btn" onClick={() => replaceGame(new Game(deserialize(serialize(game.state))))}>模拟存档重载</button>
      <pre data-testid="library-state" style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>{JSON.stringify({ folders: game.state.designFolders, designs: game.state.designOrder.map(id => ({ id, name: game.state.designs[id].name, folder: game.state.designs[id].folderId, children: game.state.designs[id].doc.shapes.filter(s => s.prim === 'sub').map(s => `d${s.p.did}`) })), nodes: game.state.blueprint.nodes.length }, null, 2)}</pre>
    </section>
    <Modals /><TipLayer /><ContextMenuHost />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
