import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { serialize } from '../../src/core/save/save'
import { SAVE_SLOT_IDS, saveSlotKey } from '../../src/core/save/slots'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

const tri = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: 0 }).doc
if (!localStorage.getItem('seeded')) {
  const legacy = new Game()
  legacy.state.res.mana = new Decimal(111)
  legacy.state.life.playTime = 60
  legacy.createDesign('原有阵图', tri())
  legacy.state.studioDraft = { name: '原有草稿', doc: tri() }
  localStorage.setItem(saveSlotKey(1), serialize(legacy.state))
  localStorage.setItem('seeded', '1')
}

// Seed the legacy key before the real runtime is imported.
const { App } = await import('../../src/ui/App')
const runtime = await import('../../src/ui/runtime')
const { activeSaveSlot, saveNow } = runtime
const { useGameChange, useSaveSlotsChange, useTicker, useUI } = await import('../../src/ui/store')
const { useStudio } = await import('../../src/ui/studio/studioStore')
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, music: 0, sfx: 0 } }))

function Fixture() {
  useGameChange(); useSaveSlotsChange(); useTicker(2)
  const game = runtime.game
  return <>
    <div style={{ position: 'absolute', inset: '46px 0 0' }}><App /></div>
    <aside style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 500, padding: '7px 12px', background: '#0a101b', fontSize: 11 }}>
      <button className="btn ghost sm" onClick={() => {
        const id = activeSaveSlot(), doc = id === 3 ? addShape(tri(), 'circle', { cx: 0, cy: 0, r: 0.4 }).doc : tri()
        game.state.res.mana = new Decimal(id * 111)
        game.state.life.playTime = id * 60
        if (!game.state.designOrder.length) game.createDesign(`阵图 ${id}`, doc)
        const canvas = useStudio.getState()
        canvas.set({ name: `草稿 ${id}` }); canvas.commit(doc)
        saveNow()
      }}>写入本档示例</button>
      <span data-testid="slot-snapshot" style={{ marginLeft: 12 }}>{JSON.stringify({
        active: activeSaveSlot(), mana: game.state.res.mana.toString(), draft: game.state.studioDraft?.name,
        slots: SAVE_SLOT_IDS.map(id => {
          const raw = localStorage.getItem(saveSlotKey(id)), s = raw ? JSON.parse(raw) : undefined
          return { id, mana: s?.res.mana ?? null, draft: s?.studioDraft?.name ?? null, shapes: s?.studioDraft?.doc.shapes.length ?? 0 }
        }),
      })}</span>
    </aside>
  </>
}

const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
