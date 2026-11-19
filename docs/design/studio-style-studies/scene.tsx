import { createRoot } from 'react-dom/client'
import { Game } from '../../../src/core/economy/game'
import { R } from '../../../src/core/registry'
import { graduationSamples } from '../../../src/content/testing/graduationPresets'
import { App } from '../../../src/ui/App'
import { holdOnlineClock, initializeSaves, replaceGame } from '../../../src/ui/runtime'
import { useUI } from '../../../src/ui/store'
import { useStudio } from '../../../src/ui/studio/studioStore'
import '../../../src/ui/styles/base.css'
import '../../../src/ui/styles/shell.css'
import '../../../src/ui/styles/blueprint.css'
import '../../../src/ui/styles/studio.css'
import '../../../src/ui/styles/views.css'
import '../../../src/ui/styles/mobile.css'
import './finish.css'
import { StudyArtwork } from './StudyArtwork'

await initializeSaves()
const g = new Game()
g.state.ward = 4
g.state.flags.started = 1
g.state.flags.altar = 1
g.state.research = ['r.square', 'r.hex', 'r.segment', 'r.ray', 'r.arc', 'r.rose', 'r.splitter', 'r.ins', 'r.ins2', 'r.ins.layout', 'r.ins.free']
g.state.rules = Object.fromEntries(R.rules.all().map(rule => [rule.id, 'mastered']))
g.state.upgrades['u.capacity'] = 24
g.invalidate()
const sample = graduationSamples(0).find(item => item.slot === 4)!
const doc = { ...sample.doc, ins: { text: 'SIGILWRIGHT', layout: 'ring' as const, start: 18, size: 1.15 } }
const id = g.createDesign('六瓣阵', doc)
g.notice(g.analyzeDoc(doc, id))
const generator = g.addNode('sigil', 220, 220, id)!
const splitter = g.addNode('splitter', 360, 220)!
const altar = g.addNode('altar', 520, 360)!
g.connect(generator, 'fire', splitter, 'in')
g.connect(splitter, 'o1', 'n1', 'in')
g.connect(splitter, 'o2', altar, 'in')
g.tick(30)
if (!replaceGame(g)) throw Error('无法载入工坊小样')
holdOnlineClock()
useUI.getState().setSettings({ guide: false, music: 0, sfx: 0, geometrySound: false, performanceWarnings: false, cursorStyle: 'system', panels: { 'studio.right': { width: 358, collapsed: false } } })
useUI.getState().openStudio(id)
useStudio.getState().load(id)
useStudio.getState().setTool('select')
useStudio.getState().set({ name: sample.name, planarView: { zoom: 0.85, px: 0, py: -6 } })
const finish = document.documentElement.dataset.finish
createRoot(document.getElementById('ui')!).render(<><App />{finish && <StudyArtwork finish={finish} />}</>)
