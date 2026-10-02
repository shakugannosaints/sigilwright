import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { exportSave, importSave } from '../../src/core/save/save'
import { game, replaceGame } from '../../src/ui/runtime'
import { Studio } from '../../src/ui/studio/Studio'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useTicker, useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { Modals } from '../../src/ui/shell/Modals'
import { Toasts } from '../../src/ui/shell/Toasts'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

// No runtime loop or beforeunload save: reload recovery relies on per-operation writes.
game.state.ward = Math.max(3, game.state.ward)
game.state.research = [...new Set([...game.state.research, 'r.ins', 'r.ins.layout', 'r.ins.free'])]
game.invalidate('stats')
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
useUI.getState().resumeStudio()
installDeviceWatch()

function Fixture() {
  useTicker(2)
  const view = useUI(s => s.view)
  const current = useStudio()
  const raw = localStorage.getItem('sigilwright.save.v1')
  const savedGame = raw ? JSON.parse(raw) : undefined
  const saved = savedGame?.studioDraft
  return (
    <main style={{ height: '100vh', display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)' }}>
      <section style={{ padding: '8px 16px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <strong>工坊草稿恢复回归</strong>
          <button className="btn sm" onClick={() => useUI.getState().setView('blueprint')}>离开工坊</button>
          <button className="btn sm" onClick={() => useUI.getState().resumeStudio()}>继续绘制</button>
          <button className="btn sm" onClick={() => useUI.getState().openStudio()}>新法阵</button>
          <button className="btn sm" onClick={() => replaceGame(new Game(importSave(exportSave(game.state))))}>导出再导入</button>
          <button className="btn sm" onClick={() => {
            localStorage.removeItem('sigilwright.save.v1')
            localStorage.removeItem('sigilwright.settings.v1')
          }}>清理测试存档</button>
        </div>
        <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify({
          当前图形: current.doc.shapes.length,
          本地草稿图形: saved?.doc.shapes.length ?? 0,
          本地图形放置次数: savedGame?.life.shapesPlaced ?? 0,
          草稿名称: saved?.name ?? null,
          草稿铭文: saved?.doc.ins?.text ?? null,
          阵图库作品: game.state.designOrder.length,
          通知数量: useUI.getState().toasts.length,
        })}</pre>
      </section>
      <div style={{ position: 'relative', minHeight: 0 }}>
        {view === 'studio' ? <Studio /> : <p style={{ padding: 24 }}>已离开工坊，可继续绘制当前草稿。</p>}
      </div>
      <Modals />
      <Toasts />
      <TipLayer />
    </main>
  )
}

const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
