import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { App } from '../../src/ui/App'
import { Game } from '../../src/core/economy/game'
import { game, replaceGame, initializeSaves } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { setLocale } from '../../src/i18n'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

await initializeSaves()
const params = new URLSearchParams(location.search)
const seeded = new Game()
seeded.state.flags.started = 1
seeded.state.flags.altar = 1
seeded.state.research = ['r.square', 'r.hex', 'r.segment']
seeded.state.researchHistory = [...seeded.state.research]
seeded.state.res.insight = new Decimal('1e100')
seeded.invalidate()
let pentDiscoveryCount = 0
seeded.bus.on('research:discovered', e => { if (e.research === 'r.pent') pentDiscoveryCount++ })
replaceGame(seeded)
useUI.setState(s => ({ view: 'studio', modal: null, settings: { ...s.settings,
  guide: false, perf: 'saver', reduceMotion: true, performanceWarnings: false,
  music: 0, sfx: 0, geometrySound: false, fontScale: Number(params.get('font') ?? 1),
  locale: params.get('locale') === 'en' ? 'en-US' : 'zh-CN', layout: 'auto' } }))
setLocale(useUI.getState().settings.locale)
useStudio.getState().load()
useStudio.getState().set({ tool: 'segment', snap: false })

function Fixture() {
 useGameChange()
 const doc = useStudio(s => s.doc)
 return <><App /><div className="fixture-controls" style={{ position: 'fixed', right: 8, top: 8, zIndex: 1000 }}>
  <button data-fixture="research" onClick={() => useUI.getState().focusCodex('r.pent')}>Research</button>
  <button data-fixture="studio" onClick={() => useUI.getState().resumeStudio()}>Studio</button>
  <button data-fixture="stage3" onClick={() => { game.state.ward = 3; game.invalidate() }}>Stage III</button>
  <output data-fixture="snapshot">{JSON.stringify({ shapes: doc.shapes.length, ward: game.state.ward,
    discoveryEvents: pentDiscoveryCount, discovered: game.researchDiscovered('r.pent'), discount: game.researchDiscount('r.pent'),
    visible: game.researchVisible('r.pent'), ready: game.researchReady('r.pent'),
    bought: game.hasResearch('r.pent'), cost: game.researchCost('r.pent').insight.toString(),
    aether: game.analyzeDoc(doc).output.aether ?? 0, rule: game.state.rules['core.pent'] })}</output>
 </div></>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
