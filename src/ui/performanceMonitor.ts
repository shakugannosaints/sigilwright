import { useEffect } from 'react'
import { observePerformance, PerformanceBoundary, reportPerformance } from '../core/performance'
import { useUI } from './store'

export function usePerformanceMonitor() {
  useEffect(() => {
    const boundary = new PerformanceBoundary()
    let frame = 0, previous = 0, resumeAt = 0, timer: number | undefined
    const sample = (s: Parameters<PerformanceBoundary['sample']>[0]) => {
      if (document.hidden || performance.now() < resumeAt || !useUI.getState().settings.performanceWarnings) return
      if (!boundary.sample(s)) return
      // Measurements can originate inside a React render; notify after it returns.
      timer = window.setTimeout(() => {
        if (useUI.getState().settings.performanceWarnings) useUI.setState({ performanceWarning: s })
        else boundary.reset()
      }, 0)
    }
    const off = observePerformance(sample)
    const offUI = useUI.subscribe((state, before) => {
      if (before.performanceWarning && !state.performanceWarning) boundary.acknowledge(performance.now())
      if (state.settings.performanceWarnings !== before.settings.performanceWarnings) boundary.reset()
    })
    const visibility = () => { previous = 0; resumeAt = performance.now() + 2000 }
    document.addEventListener('visibilitychange', visibility)
    const tick = (now: number) => {
      if (!document.hidden && now >= resumeAt && previous) reportPerformance('frame', now - previous, now)
      previous = document.hidden ? 0 : now
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => { off(); offUI(); cancelAnimationFrame(frame); window.clearTimeout(timer); document.removeEventListener('visibilitychange', visibility) }
  }, [])
}
