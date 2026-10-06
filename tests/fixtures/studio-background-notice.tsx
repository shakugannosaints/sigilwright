import { memo, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game } from '../../src/ui/runtime'
import { DisplayActivity } from '../../src/ui/kit/DisplayActivity'
import { TipLayer } from '../../src/ui/kit/Tip'
import { Studio } from '../../src/ui/studio/Studio'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Isolated runtime Game; no initializeSaves, replaceGame, saveNow or game loop.
game.state = new Game().state
game.state.research = ['r.square']
game.state.techniques = R.techniques.all().map(t => t.id)
game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, r.id === 'st.incircle' ? 'unknown' : 'mastered']))
game.invalidate('stats')
let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .2, rot: 0 }).doc
for (const r of [.1, .25, .4, .55, .7]) doc = addShape(doc, 'circle', { cx: 0, cy: 0, r }).doc
const smallCircle = doc.shapes.find(s => s.prim === 'circle' && s.p.r === .1)!.id
const baseline = game.analyzeDoc(doc)
// Suppress unrelated initial discoveries, without awarding the two targets.
game.state.named = Object.fromEntries(baseline.named.map(n => [n.id, 1]))
const cost = game.researchCost('r.precision')
for (const [id, amount] of Object.entries(cost)) game.state.res[id] = new Decimal(amount)
game.state.studioDraft = { name: '遮挡下的精度研究', doc }
game.invalidate('stats')
useUI.setState(s => ({ view: 'studio', studioDesign: undefined, studioResume: true, modal: { kind: 'keys' },
  settings: { ...s.settings, guide: false, geometrySound: false, reduceMotion: true, music: 0, sfx: 0, layout: 'desktop' } }))
useStudio.getState().load(undefined, { resume: true })
const sourceDoc = useStudio.getState().doc
const started = performance.now()
const initial = {
  precision: game.precision(), circleReason: baseline.features.byId.get(smallCircle)?.reason,
  hasIncircle: baseline.unknown.includes('st.incircle'), hasRings: baseline.named.some(n => n.id === 'named.c.rings'),
  capacityLevel: game.state.upgrades['u.capacity'] ?? 0,
}
let noticeCalls = 0, callsAtResearch = 0, researchAt: number | undefined, purchased = false
const events: { type: string; id: string; afterResearch: boolean }[] = []
const notice = game.notice.bind(game)
game.notice = analysis => { noticeCalls++; notice(analysis) }
const offRule = game.bus.on('rule:mastered', ({ rule, via }) => {
  if (rule === 'st.incircle') events.push({ type: via, id: rule, afterResearch: researchAt !== undefined })
})
const offNamed = game.bus.on('named:found', ({ id }) => {
  if (id === 'named.c.rings') events.push({ type: 'named', id, afterResearch: researchAt !== undefined })
})

function readReport() {
  const analysis = game.draftAnalysis(sourceDoc)
  const settled = !!analysis && noticeCalls > 0 && performance.now() - started > 900
  const setupOk = initial.precision === .12 && initial.circleReason === 'precision' && !initial.hasIncircle && !initial.hasRings
    && initial.capacityLevel === 0
  const learned = game.state.rules['st.incircle'] === 'mastered'
  const named = !!game.state.named['named.c.rings']
  const paid = Object.keys(cost).every(id => game.state.res[id].eq(0))
  const unchangedDraft = sourceDoc === useStudio.getState().doc
  const afterResearch = researchAt === undefined ? 0 : performance.now() - researchAt
  const passed = setupOk && purchased && paid && learned && named && (game.state.upgrades['u.capacity'] ?? 0) === 1
    && noticeCalls > callsAtResearch && analysis?.features.byId.get(smallCircle)?.active === true
    && events.length === 2 && events.every(event => event.afterResearch) && unchangedDraft && game.state.life.playTime === 0
  const status = !setupOk ? 'invalid-setup' : passed ? 'passed' : researchAt !== undefined ? afterResearch > 5000 ? 'failed' : 'running'
    : settled ? 'ready' : 'settling'
  return { status, displayActive: false, initial, purchased, paid, precision: game.precision(), researchLevel: game.researchLevel('r.precision'),
    settledPreview: !!analysis, smallCircleActive: analysis?.features.byId.get(smallCircle)?.active ?? false,
    learnedIncircle: learned, foundRings: named, capacityLevel: game.state.upgrades['u.capacity'] ?? 0,
    noticeCalls, noticesAfterResearch: researchAt === undefined ? 0 : noticeCalls - callsAtResearch,
    unchangedDraft, playTime: game.state.life.playTime, memoryWrites: Number(document.documentElement.dataset.memoryWrites), events }
}

// Telemetry must never render Studio: otherwise its own polling could conceal a
// missing game-change subscription in the covered component under test.
const CoveredStudio = memo(function CoveredStudio() {
  return <DisplayActivity active={false}><Studio /></DisplayActivity>
})
function Controls() {
  const [report, setReport] = useState(readReport)
  useEffect(() => {
    const timer = window.setInterval(() => setReport(readReport()), 100)
    return () => window.clearInterval(timer)
  }, [])
  const research = () => {
    if (readReport().status !== 'ready') return
    callsAtResearch = noticeCalls
    researchAt = performance.now()
    // This is the real payment / research / invalidate(stats) path. Neither the
    // document, UI store nor parent of Studio changes when this button is used.
    purchased = game.research('r.precision')
    setReport(readReport())
  }
  return <section className="notice-controls">
    <strong>遮挡期间工坊发现回归</strong>
    <p>工作台始终处于 DisplayActivity(false)。等待 ready 后研究精度：半径 0.1 的内切圆进入识别，掌握内切阵律，并发现五同心圆、领取 1 级容量奖励。</p>
    <button className="btn primary" data-testid="research-precision" disabled={report.status !== 'ready'} onClick={research}>遮挡期间完成精度研究</button>
    <button className="btn" onClick={() => location.reload()}>重置内存场景</button>
    <output id="studio-notice-report" data-testid="studio-notice-report" data-status={report.status}>{JSON.stringify(report)}</output>
  </section>
}

const root = createRoot(document.getElementById('root')!)
root.render(<>
  <style>{`.notice-controls{position:relative;z-index:10;padding:12px;background:#10182c;color:#eee;min-height:160px}.notice-controls p{margin:6px 0;font-size:13px}.notice-controls button{margin:0 8px 6px 0}.notice-controls output{display:block;font:11px/1.5 monospace;overflow-wrap:anywhere}.notice-stage{position:relative;height:calc(100dvh - 230px);min-height:360px}.notice-cover{position:absolute;inset:0;z-index:5;background:#10182c66;display:grid;place-items:center;pointer-events:auto}.notice-cover span{padding:12px;background:#10182cee;color:#e8c47a;pointer-events:none}`}</style>
  <Controls />
  <main className="notice-stage"><CoveredStudio /><div className="notice-cover" data-testid="studio-cover"><span>工作台被遮挡，显示订阅暂停；发现与奖励仍应继续。</span></div></main>
  <TipLayer />
</>)
if (import.meta.hot) import.meta.hot.dispose(() => { root.unmount(); offRule(); offNamed(); game.notice = notice })
