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
import { R } from '../../src/core/registry'
import { curveScoresFor } from '../../src/ui/stars/curveScores'

const telemetry = {
  context: 'ward 6, all research and mastered rules, precision .02; fresh isolated save',
  started: performance.now(), imports: [] as any[], calls: [] as any[], counts: {} as Record<string, number>,
  workers: [] as any[], longtasks: [] as any[], frameGaps: [] as any[], clicks: [] as any[], errors: [] as string[],
}
const elapsed = () => +(performance.now() - telemetry.started).toFixed(1)
for (const name of ['analysisFor', 'analyzeDoc', 'curveQuality', 'importDesignBundle', 'tick'] as const) {
  const original = game[name].bind(game) as (...args: any[]) => any
  ;(game as any)[name] = (...args: any[]) => {
    const at = elapsed(), begin = performance.now(), stack = name === 'tick' ? '' : new Error().stack
    try { return original(...args) }
    finally {
      const ms = performance.now() - begin
      telemetry.counts[name] = (telemetry.counts[name] ?? 0) + 1
      if (ms >= 25 || name === 'importDesignBundle') telemetry.calls.push({ name, at, ms: +ms.toFixed(2), stack })
      if (name === 'importDesignBundle') telemetry.imports.push({ at, ms: +ms.toFixed(2), designs: game.state.designOrder.length })
    }
  }
}
const NativeWorker = window.Worker
window.Worker = class TracedWorker extends NativeWorker {
  record: any
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options)
    this.record = { url: String(url), createdAt: elapsed(), messages: [], posts: [] }
    telemetry.workers.push(this.record)
    this.addEventListener('message', ({ data }) => {
      this.record.messages.push({ at: elapsed(), type: data?.type, progress: data?.progress, done: data?.done, error: data?.error, performanceMs: data?.performanceMs,
        results: data?.results?.length, result: !!data?.result, kind: data?.kind })
    })
    this.addEventListener('error', event => { this.record.error = event.message })
  }
  postMessage(message: any, options?: any) {
    const start = performance.now()
    super.postMessage(message, options)
    this.record.posts.push({ at: elapsed(), ms: +(performance.now() - start).toFixed(2), id: message.id, base: !!message.base })
  }
  terminate() { this.record.terminatedAt ??= elapsed(); super.terminate() }
}
try {
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) telemetry.longtasks.push({ at: +(entry.startTime - telemetry.started).toFixed(1), ms: +entry.duration.toFixed(1) })
  }).observe({ entryTypes: ['longtask'] })
} catch {}
let previousFrame = performance.now()
function frame(now: number) {
  const gap = now - previousFrame
  if (gap > 100) telemetry.frameGaps.push({ at: elapsed(), ms: +gap.toFixed(1) })
  previousFrame = now
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.addEventListener('error', event => telemetry.errors.push(String(event.message)))
window.addEventListener('unhandledrejection', event => telemetry.errors.push(String(event.reason)))
document.addEventListener('click', event => {
  const button = (event.target as HTMLElement)?.closest('button')
  if (!button) return
  const label = button.textContent?.trim()
  const item: any = { label, at: elapsed() }
  telemetry.clicks.push(item)
  setTimeout(() => { item.nextTaskAt = elapsed(); item.delayMs = +(item.nextTaskAt - item.at).toFixed(1) }, 0)
}, true)

game.state.ward = 6
game.state.research = R.research.all().map(r => r.id)
game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
game.state.life.precisionBest = .02
game.invalidate()
useUI.getState().setSettings({ guide: false, music: 0, sfx: 0, reduceMotion: true, geometrySound: false, performanceWarnings: false })
useUI.getState().setView('blueprint')

function Diagnostics() {
  const [, refresh] = useState(0)
  const [pings, setPings] = useState(0)
  useEffect(() => { const interval = setInterval(() => refresh(n => n + 1), 250); return () => clearInterval(interval) }, [])
  return <aside id="diagnostics">
    <div><strong>真实界面导入诊断 · 隔离存档</strong>　
      <button onClick={() => useUI.getState().setModal({ kind: 'import-design' })}>打开真实导入窗口</button>　
      <button onClick={() => setPings(n => n + 1)}>响应测试 {pings}</button>　
      <button onClick={() => { stopLoop(); curveScoresFor(game).dispose() }}>停止诊断运行</button>
    </div>
    <details><summary>诊断数据：导入 {telemetry.imports.length}；主线程长任务 {telemetry.longtasks.length}；Worker {telemetry.workers.length}</summary>
      <pre data-testid="telemetry">{JSON.stringify({ ...telemetry, elapsed: elapsed(), pings, designs: game.state.designOrder.map(id => ({ id, shapes: game.state.designs[id].doc.shapes.length })),
        curvePending: curveScoresFor(game).pending(), curveError: curveScoresFor(game).error,
        libraryState: document.querySelector('[data-library-state]')?.getAttribute('data-library-state'),
      }, null, 2)}</pre>
    </details>
  </aside>
}
createRoot(document.getElementById('fixture-app')!).render(<App />)
createRoot(document.getElementById('fixture-metrics')!).render(<Diagnostics />)
