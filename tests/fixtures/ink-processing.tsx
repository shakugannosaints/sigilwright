import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { executeTestCode } from '../../src/content/testing/cheats'
import reference from '../../docs/reviews/2026-10-10/graduation-unity/results.json'
import { emptyDoc } from '../../src/core/sigil/types'
import { analyzeProcessing } from '../../src/core/ink/processing'
import { fmtMul } from '../../src/core/math/format'
import { t, useLocale } from '../../src/i18n'
import { processingExamples } from './processingExamples'
import { game, initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Isolated, memory-only live game. Real graduation drawings and the recorded
// mature investments remove waiting; research and coatings still pay normally.
await initializeSaves()
const g = new Game()
executeTestCode(g, 'whosyourdaddy')
const checkpoint = reference.rows.at(-1)!.beforeUnity
g.state.upgrades = { ...checkpoint.upgrades }
g.state.life.sealTotal = new Decimal(checkpoint.lifetimeSeals)
g.state.flags.started = 1; g.state.flags.ending = 1; g.state.flags['ink.0'] = 1; g.state.ward = 6
g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
  usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'ink').map(r => r.id)
for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(id.startsWith('ink.') ? 10000 : '1e500')
g.invalidate()
for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'processing', 'similar', 'opposite'])
  if (!g.research(`r.ink.${id}`)) throw new Error(`Fixture research failed: ${id}`)
const names: Record<string, string> = { direct: '单环', winding: '双环环域', parallel: '六瓣轮转', concentrated: '六瓣·偏置染色', shortcut: '双环·横切', mixer: '两仪调和', separate: '两仪·统一混色', unpainted: '无色单环', closed: '三圆闭切', generator: '生成阵·三重围合', amplifier: '增幅阵·六瓣轮转' }
const examples = processingExamples(220)
examples.amplifier = examples.parallel
const ids = Object.fromEntries(Object.entries(examples).map(([name, doc]) => [name, g.createDesign(names[name], doc)]))
const dyer = g.addNode('ink-dyer', 2320, 0)!, mixer = g.addNode('ink-mixer', 2700, 0)!
const split = g.addNode('splitter', 1950, 100)!, fusion = g.addNode('fusion', 1950, 520)!
const last = g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-amp-')).at(-1)!
g.setNodeCfg(split, { n: 3 }); g.setNodeCfg(fusion, { recipe: 0 })
g.setNodeCfg(dyer, { color: 0, auto: 1 }); g.setNodeCfg(mixer, { color: 4, auto: 1 })
const source = g.addNode('ink-source', 1950, 850)!
for (const [from, port, to] of [[last.id, 'out', split], [split, 'o1', dyer], [split, 'o2', fusion], [fusion, 'out', mixer], [split, 'o3', source]])
  if (!g.connect(from, port, to, 'in')) throw new Error('Fixture feed failed')
g.removeNodes(g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-') && n.type !== 'sigil' && n.id !== 'gp-merge').map(n => n.id))
g.setInkProcessingDesign(dyer, ids.parallel); g.setInkProcessingDesign(mixer, ids.mixer)
replaceGame(g)
useUI.setState(s => ({ modal: null, settings: { ...s.settings, music: 0, sfx: 0, guide: false, geometrySound: false, perf: 'saver', promptKindChange: false } }))
const load = (name: string) => {
  game.state.studioDraft = undefined
  const secondary = ['mixer', 'separate'].includes(name)
  game.setNodeCfg(dyer, { auto: secondary ? 0 : 1, color: name === 'closed' ? 3 : 0 }); game.setNodeCfg(mixer, { auto: secondary ? 1 : 0 })
  game.setInkProcessingDesign(secondary ? mixer : dyer, ids[name])
  useUI.getState().openStudio(ids[name]); useStudio.getState().set({ solveEnabled: true, processingRecipe: ['generator', 'amplifier'].includes(name) ? undefined : secondary ? 'steam' : name === 'closed' ? 'wind' : 'fire' })
}
load('parallel')
Object.assign(window, { inkProcessingFixture: { ui: useUI, studio: useStudio, load, ids, dyer, mixer, get game() { return game } } })
function Controls() {
  useLocale()
  const [report, setReport] = useState({ processing: true, factor: 0, rate: 0, capacity: 0 })
  useEffect(() => {
    const update = () => {
      const s = useStudio.getState(), a = s.processingRecipe ? analyzeProcessing(s.doc, s.processingRecipe, game.ctx()) : undefined
      const status = game.productionFor().devices.get(s.processingRecipe === 'steam' ? mixer : dyer)
      setReport({ processing: !!a, factor: a?.factor ?? 0, rate: status?.rate.mul(60).toNumber() ?? 0, capacity: status?.capacity.mul(60).toNumber() ?? 0 })
    }
    update(); const timer = setInterval(update, 250); return () => clearInterval(timer)
  }, [])
  return <><div className="fixture-buttons">{Object.entries(names).map(([id, name]) => <button className="btn sm" key={id} data-case={id} onClick={() => load(id)}>{name}</button>)}
    <button className="btn sm" onClick={() => useUI.getState().setView('blueprint')}>实际生产</button>
  </div><output data-testid="processing-state">{report.processing ? <>{t('processing.factor')} {fmtMul(report.factor)} · {t('ink.output')} {report.rate.toFixed(2)}/min · {t('ink.processing', { n: report.capacity.toFixed(2) })}</> : t('processing.nativePreview')}</output></>
}
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;overflow-x:auto}.fixture-buttons>.btn{flex:none;font-size:.625rem}[data-testid="processing-state"]{display:block;font:.625rem monospace;white-space:nowrap;overflow:hidden}'
document.head.append(style)
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
