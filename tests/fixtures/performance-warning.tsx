import { createRoot } from 'react-dom/client'
import '../../src/content'
import { measurePerformance, reportBackgroundPerformance } from '../../src/core/performance'
import { useStudio } from '../../src/ui/studio/studioStore'
import { usePerformanceMonitor } from '../../src/ui/performanceMonitor'
import { Modals } from '../../src/ui/shell/Modals'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'

function stall(ms: number) {
  const end = performance.now() + ms
  while (performance.now() < end) { /* Controlled main-thread workload for regression. */ }
}
function Fixture() {
  usePerformanceMonitor()
  const enabled = useUI(s => s.settings.performanceWarnings)
  return <main className="studio-canvas" style={{ padding: 32 }}>
    <h1>性能边界提醒回归</h1>
    <p>使用可控的实际主线程停顿验证计时与弹窗；本页面不读取玩家存档。</p>
    <p role="status">性能提醒：{enabled ? '开启' : '关闭'}</p>
    <button className="btn" onClick={() => measurePerformance('solve', () => stall(1700))}>产生严重解算停顿</button>
    <button className="btn" onClick={() => stall(1700)}>产生严重绘制帧停顿</button>
    <button className="btn" onClick={() => reportBackgroundPerformance('solve', 30000)}>模拟后台耗时</button>
    <button className="btn" onClick={() => useUI.getState().setModal({ kind: 'settings' })}>打开设置</button>
    <button className="btn" onClick={() => {
      useUI.getState().setModal({ kind: 'settings' })
      window.setTimeout(() => measurePerformance('solve', () => stall(1700)), 0)
    }}>在设置中触发停顿</button>
    <Modals />
  </main>
}
useUI.setState({ view: 'studio' })
useStudio.setState({ solveReady: true })
createRoot(document.getElementById('root')!).render(<Fixture />)
