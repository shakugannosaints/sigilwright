import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import { App } from '../../src/ui/App'
import { game, stopLoop } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { summariesFor } from '../../src/ui/blueprint/librarySummaries'
import { curveScoresFor } from '../../src/ui/stars/curveScores'

const started = performance.now(), workers: any[] = [], actions: any[] = [], errors: string[] = [], longtasks: any[] = []
const elapsed = () => +(performance.now() - started).toFixed(1)
const NativeWorker = window.Worker
window.Worker = class TracedWorker extends NativeWorker {
  record: any
  constructor(url: string | URL, options?: WorkerOptions) {
    const kind = ['analysis', 'economy', 'library', 'hints'].includes(options?.name ?? '') ? options!.name : undefined
    const observed = new URL('./sub-recompute-native.worker.ts', import.meta.url)
    if (kind) observed.searchParams.set('target', kind)
    super(kind ? observed : url, options)
    this.record = { kind: kind ?? String(url), createdAt: elapsed(), posts: [], replies: [] }; workers.push(this.record)
    this.addEventListener('message', ({ data }) => this.record.replies.push({ at: elapsed(), id: data.id ?? data.seq,
      type: data.type ?? (data.results ? 'summary' : data.economy ? 'economy' : 'other'), done: data.done,
      error: data.error, diagnostic: data.diagnostic }))
    this.addEventListener('error', event => errors.push(event.message))
  }
  postMessage(message: any, options?: any) {
    this.record.posts.push({ at: elapsed(), id: message.id ?? message.seq, snapshot: !!message.snapshot, requests: message.requests?.length })
    super.postMessage(message, options)
  }
  terminate() { this.record.terminatedAt ??= elapsed(); super.terminate() }
}
window.addEventListener('error', event => errors.push(event.message))
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
try { new PerformanceObserver(list => list.getEntries().forEach(e => longtasks.push({ at: elapsed(), ms: e.duration }))).observe({ entryTypes: ['longtask'] }) } catch {}
game.state.ward = 6; game.state.research = R.research.all().map(r => r.id)
game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
game.state.flags['legacy.subStarDepth'] = 2; game.state.life.precisionBest = .02; game.invalidate()
const triangle = (r = .5) => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: r, rot: 0 }).doc
const small = game.createDesign('基础子体', triangle())
let dense = emptyDoc()
for (let i = 0; i < 48; i++) dense = addShape(dense, 'tri', { cx: .04 * Math.sin(i * .73), cy: .04 * Math.cos(i * .53), R: .65 + i % 7 * .025, rot: i * .067 }).doc
dense = addShape(dense, 'sub', { did: Number(small.slice(1)), cx: .5, cy: 0, r: .2, rot: 0 }).doc
const body = game.createDesign('密集子阵', dense)
let outer = emptyDoc()
for (const [cx, cy] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]])
  outer = addShape(outer, 'sub', { did: Number(body.slice(1)), cx, cy, r: .3, rot: 0 }).doc
const a = game.createDesign('母阵 A', outer), b = game.createDesign('母阵 B', outer), other = game.createDesign('无关作品', triangle(.3))
useUI.getState().setSettings({ guide: false, music: 0, sfx: 0, geometrySound: false, performanceWarnings: false, reduceMotion: true })
useUI.getState().setView('blueprint')
const appRoot = createRoot(document.getElementById('fixture-app')!)
appRoot.render(<App />)
function act(name: string, run: () => void) { actions.push({ name, at: elapsed() }); run() }
function Diagnostics() {
  const [, refresh] = useState(0)
  const [stopped, setStopped] = useState(false)
  useEffect(() => { const timer = setInterval(() => refresh(n => n + 1), 200); return () => clearInterval(timer) }, [])
  return <aside id="diagnostics">
    <strong>子阵缓存原生诊断 · 隔离存档</strong>　
    <button onClick={() => act('open A', () => useUI.getState().openStudio(a))}>打开母阵 A</button>　
    <button onClick={() => act('rotate outer', () => {
      const state = useStudio.getState(), doc = structuredClone(state.doc)
      doc.shapes[0].p.rot = (doc.shapes[0].p.rot ?? 0) + .01; state.commit(doc)
    })}>微调外层朝向</button>　
    <button onClick={() => act('unrelated edit', () => game.saveDesign(other, triangle(.31)))}>修改无关作品</button>　
    <button onClick={() => act('open B', () => useUI.getState().openStudio(b))}>打开母阵 B</button>　
    <button onClick={() => act('blueprint', () => useUI.getState().setView('blueprint'))}>返回蓝图</button>　
    <button onClick={() => act('stop', () => { stopLoop(); curveScoresFor(game).dispose(); appRoot.unmount(); setStopped(true) })}>停止诊断</button>
    <details><summary>诊断数据：Worker {workers.length}；待更新摘要 {summariesFor(game).pending(game).length}；错误 {errors.length}</summary>
      <pre data-testid="telemetry">{JSON.stringify({ elapsed: elapsed(), stopped, workers, actions, errors, longtasks,
        pendingSummaries: summariesFor(game).pending(game).length,
        editorId: useStudio.getState().designId, view: useUI.getState().view,
        busyPanels: [...document.querySelectorAll('[aria-busy="true"]')].map(el => ({ tag: el.tagName, class: el.className })),
      }, null, 2)}</pre>
    </details>
  </aside>
}
createRoot(document.getElementById('fixture-metrics')!).render(<Diagnostics />)
