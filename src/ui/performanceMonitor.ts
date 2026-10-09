import { useEffect } from 'react'
import { InteractionPerformanceWindow, observePerformance, PerformanceBoundary, reportPerformance } from '../core/performance'
import { useStudio } from './studio/studioStore'
import { useUI } from './store'

export function usePerformanceMonitor() {
  useEffect(() => {
    const boundary = new PerformanceBoundary(), interaction = new InteractionPerformanceWindow()
    let frame = 0, previous = 0, resumeAt = 0, timer: number | undefined
    const eligible = (at: number, startedAt = at) => {
      const ui = useUI.getState(), studio = useStudio.getState()
      if (document.hidden || at < resumeAt || ui.view !== 'studio' || ui.modal || !ui.settings.performanceWarnings) return false
      const paintPending = !!document.querySelector('.studio-canvas [data-nested-renderer][data-state="pending"], .studio-canvas [data-nested-renderer][data-state="refining"]')
      interaction.update(String(ui.studioNonce), (!studio.solveEnabled || studio.solveReady) && !paintPending, at)
      return interaction.allows(startedAt)
    }
    const discard = () => { previous = 0; window.clearTimeout(timer); boundary.discard() }
    const sample = (s: Parameters<PerformanceBoundary['sample']>[0]) => {
      if (s.source !== 'frame' || !eligible(s.at, s.at - s.ms) || !boundary.sample(s)) return
      // Do not let a delayed notification leak into loading, another page or a dialog.
      timer = window.setTimeout(() => {
        if (eligible(performance.now(), s.at - s.ms)) useUI.setState({ performanceWarning: s })
        else boundary.discard()
      }, 0)
    }
    const off = observePerformance(sample)
    const offUI = useUI.subscribe((state, before) => {
      if (before.performanceWarning && !state.performanceWarning) boundary.acknowledge(performance.now())
      if (state.view !== before.view || state.studioNonce !== before.studioNonce || state.modal !== before.modal) {
        discard(); resumeAt = performance.now() + 2000
        if (state.view !== before.view || state.studioNonce !== before.studioNonce) interaction.update('leaving', false, performance.now())
      }
      if (state.settings.performanceWarnings !== before.settings.performanceWarnings) { discard(); boundary.reset() }
    })
    const activity = (e: Event) => {
      const ui = useUI.getState(), target = e.target as Element | null
      if (ui.view !== 'studio' || ui.modal || !target) return
      if (e.type === 'keydown') {
        if (target.closest('input, textarea, [contenteditable="true"]')) return
      } else if (!target.closest('.studio-canvas')) return
      const now = performance.now()
      interaction.activity(now)
      if (!previous && eligible(now)) previous = now
    }
    const events = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const
    for (const event of events) document.addEventListener(event, activity, { capture: true, passive: true })
    const visibility = () => { discard(); resumeAt = performance.now() + 2000 }
    document.addEventListener('visibilitychange', visibility)
    const tick = (now: number) => {
      const enabled = eligible(now)
      if (previous && eligible(now, previous)) reportPerformance('frame', now - previous, now)
      previous = enabled ? now : 0
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      off(); offUI(); cancelAnimationFrame(frame); window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
      for (const event of events) document.removeEventListener(event, activity, true)
    }
  }, [])
}
