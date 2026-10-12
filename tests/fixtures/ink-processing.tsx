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
import { processingShowcase } from './processingShowcase'
import { processingRoutes } from './processingRoutes'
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
for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'processing', 'domains', 'coordination', 'similar', 'opposite'])
  if (!g.research(`r.ink.${id}`)) throw new Error(`Fixture research failed: ${id}`)
const query = new URLSearchParams(location.search), routeMode = query.get('routes') === '1', showcase = query.get('showcase') === '1' || routeMode
const schemes = routeMode ? processingRoutes(220) : processingShowcase(220)
const names: Record<string, string> = showcase ? Object.fromEntries(Object.entries(schemes).map(([id, s]) => [id, s.name])) : { direct: '单环', winding: '双环环域', parallel: '六瓣轮转', concentrated: '六瓣·偏置染色', shortcut: '双环·横切', mixer: '两仪调和', separate: '两仪·统一混色', unpainted: '无色单环', closed: '三圆闭切', generator: '生成阵·三重围合', amplifier: '增幅阵·六瓣轮转' }
const examples = showcase ? Object.fromEntries(Object.entries(schemes).map(([id, s]) => [id, s.doc])) : processingExamples(220)
if (!showcase) examples.amplifier = examples.parallel
const ids = Object.fromEntries(Object.entries(examples).map(([name, doc]) => [name, g.createDesign(names[name], name === 'amplifier' || name === 'generator' ? doc : { ...doc, purpose: 'processing' })]))
const dyer = g.addNode('ink-dyer', 2320, 0)!, mixer = g.addNode('ink-mixer', 2700, 0)!
const split = g.addNode('splitter', 1950, 100)!, fusion = g.addNode('fusion', 1950, 520)!
const last = g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-amp-')).at(-1)!
g.setNodeCfg(split, { n: 3 }); g.setNodeCfg(fusion, { recipe: 0 })
g.setNodeCfg(dyer, { color: 0, auto: 1 }); g.setNodeCfg(mixer, { color: 4, auto: 1 })
const source = g.addNode('ink-source', 1950, 850)!
for (const [from, port, to] of [[last.id, 'out', split], [split, 'o1', dyer], [split, 'o2', fusion], [fusion, 'out', mixer], [split, 'o3', source]])
  if (!g.connect(from, port, to, 'in')) throw new Error('Fixture feed failed')
g.removeNodes(g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-') && n.type !== 'sigil' && n.id !== 'gp-merge').map(n => n.id))
g.setInkProcessingDesign(dyer, ids[routeMode ? 'route-flower-center' : showcase ? 'show-flower' : 'parallel']); g.setInkProcessingDesign(mixer, ids[routeMode ? 'route-dual-start' : showcase ? 'show-steam' : 'mixer'])
replaceGame(g)
useUI.setState(s => ({ modal: null, settings: { ...s.settings, music: 0, sfx: 0, guide: false, geometrySound: false, perf: 'saver', promptKindChange: false } }))
const load = (name: string) => {
  if (!ids[name]) throw new Error(`Unknown processing case: ${name}`)
  game.state.studioDraft = undefined
  const recipe = showcase ? schemes[name].recipe : ['mixer', 'separate'].includes(name) ? 'steam' : name === 'closed' ? 'wind' : 'fire'
  const secondary = recipe === 'steam'
  game.setNodeCfg(dyer, { auto: secondary ? 0 : 1, color: name === 'closed' ? 3 : 0 }); game.setNodeCfg(mixer, { auto: secondary ? 1 : 0 })
  game.setInkProcessingDesign(secondary ? mixer : dyer, ids[name])
  useUI.getState().openStudio(ids[name]); useStudio.getState().set({ solveEnabled: true, processingRecipe: ['generator', 'amplifier'].includes(name) ? undefined : recipe })
}
const initial = query.get('case')
const setStage = (stage: number) => {
  for (const [id, level] of [['r.ink.domains', 2], ['r.ink.coordination', 3]] as const) {
    game.state.research = game.state.research.filter(r => r !== id)
    if (stage >= level) game.state.research.push(id)
  }
  game.invalidate()
}
if (query.has('stage')) setStage(Number(query.get('stage')))
load(initial && ids[initial] ? initial : routeMode ? 'route-flower-center' : showcase ? 'show-flower' : 'parallel')
Object.assign(window, { inkProcessingFixture: { ui: useUI, studio: useStudio, load, setStage, ids, dyer, mixer, get game() { return game } } })
function Controls() {
  useLocale()
  const [report, setReport] = useState({ processing: true, factor: 0, yield: 1, rate: 0, capacity: 0, designId: '' })
  useEffect(() => {
    const update = () => {
      const s = useStudio.getState(), a = s.processingRecipe ? analyzeProcessing(s.doc, s.processingRecipe, game.ctx()) : undefined
      const status = game.productionFor().devices.get(s.processingRecipe === 'steam' ? mixer : dyer)
      setReport({ processing: !!a, factor: a?.factor ?? 0, yield: a?.yield ?? 1, rate: status?.rate.mul(60).toNumber() ?? 0, capacity: status?.capacity.mul(60).toNumber() ?? 0, designId: s.designId ?? '' })
    }
    update(); const timer = setInterval(update, 250); return () => clearInterval(timer)
  }, [])
  return <>{showcase && <p className="showcase-caption">加工阵方案与对照 · 染色方案均使用 220 点总墨 · 库存充足时核验生产能力</p>}<div className="fixture-buttons">{Object.entries(names).map(([id, name]) => <button className={`btn sm ${ids[id] === report.designId ? 'on' : ''}`} key={id} data-case={id} data-showcase-role={showcase ? schemes[id].role : undefined} onClick={() => load(id)}>{name}</button>)}
    <button className="btn sm" onClick={() => useUI.getState().setView('blueprint')}>实际生产</button>
    <a className="btn sm" href={showcase ? '?v=regions' : '?showcase=1'}>{showcase ? '区域规则示例' : '加工阵方案核验'}</a>
  </div><output data-testid="processing-state">{report.processing ? <>{t('processing.factor')} {fmtMul(report.factor)} · {t('ink.output')} {report.rate.toFixed(2)}/min · {t('ink.processing', { n: report.capacity.toFixed(2) })}</> : t('processing.nativePreview')}</output></>
}
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;overflow-x:auto}.fixture-buttons>.btn{flex:none;font-size:.625rem}[data-testid="processing-state"]{display:block;font:.625rem monospace;white-space:nowrap;overflow:hidden}'
if (showcase) style.textContent += '.showcase-caption{margin:0 0 4px;font-size:.625rem;color:var(--dim)}.fixture-buttons [data-showcase-role="control"]{opacity:.75}@media(min-width:1000px){.fixture-buttons{flex-wrap:wrap;overflow:visible}}'
document.head.append(style)
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
