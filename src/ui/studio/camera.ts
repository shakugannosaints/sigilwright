import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { game } from '../runtime'
import { useStudio } from './studioStore'

export interface CameraView { zoom: number; px: number; py: number }
interface CameraSchedule {
  frame(run: () => void): number; cancelFrame(id: number): void
  later(run: () => void, ms: number): number; cancelLater(id: number): void
}
const same = (a: CameraView, b: CameraView) => a.zoom === b.zoom && a.px === b.px && a.py === b.py

/** Every input updates current synchronously. Only display commits are coalesced;
 * preference writes wait for quiet input, with a checkpoint during long gestures. */
export class FrameCamera {
  current: CameraView
  private displayed: CameraView
  private saved: CameraView
  private frame?: number
  private quiet?: number
  private checkpoint?: number
  private epoch = 0
  private active = true
  constructor(initial: CameraView, private display: (view: CameraView) => void, private save: (view: CameraView) => void,
    // A state update queued after RAF can miss that frame's paint. Commit the
    // coalesced camera inside RAF; otherwise batching can add input latency.
    private schedule: CameraSchedule = { frame: fn => requestAnimationFrame(() => flushSync(fn)), cancelFrame: id => cancelAnimationFrame(id),
      later: (fn, ms) => window.setTimeout(fn, ms), cancelLater: id => window.clearTimeout(id) }) {
    this.current = this.displayed = this.saved = initial
  }
  get pending() { return !same(this.current, this.displayed) }
  resume() { this.active = true; this.flush() }
  update = (change: CameraView | ((view: CameraView) => CameraView)) => {
    if (!this.active) return
    const next = typeof change === 'function' ? change(this.current) : change
    if (same(next, this.current)) return
    this.current = next
    const epoch = this.epoch
    if (this.frame === undefined) this.frame = this.schedule.frame(() => { if (this.active && epoch === this.epoch) this.flush() })
    if (this.quiet !== undefined) this.schedule.cancelLater(this.quiet)
    this.quiet = this.schedule.later(() => { if (this.active && epoch === this.epoch) this.persist() }, 220)
    this.checkpoint ??= this.schedule.later(() => { if (this.active && epoch === this.epoch) this.persist() }, 1000)
  }
  flush = () => {
    if (this.frame !== undefined) this.schedule.cancelFrame(this.frame)
    this.frame = undefined
    if (!this.active || !this.pending) return
    this.displayed = this.current; this.display(this.current)
  }
  persist = () => {
    if (this.quiet !== undefined) this.schedule.cancelLater(this.quiet)
    if (this.checkpoint !== undefined) this.schedule.cancelLater(this.checkpoint)
    this.quiet = this.checkpoint = undefined
    if (!this.active || same(this.saved, this.current)) return
    this.saved = this.current; this.save(this.current)
  }
  dispose() {
    this.persist(); this.active = false; this.epoch++
    if (this.frame !== undefined) this.schedule.cancelFrame(this.frame)
    this.frame = undefined
  }
}

export function useStudioCamera(initial: CameraView) {
  const [view, display] = useState(initial)
  const [camera] = useState(() => {
    const owner = game, epoch = useStudio.getState().canvasEpoch
    return new FrameCamera(initial, display, next => {
      const current = useStudio.getState()
      // An old canvas may unmount after a new design/save has already loaded.
      if (game === owner && current.canvasEpoch === epoch && (!current.planarView || !same(current.planarView, next))) current.set({ planarView: next })
    })
  })
  useEffect(() => {
    camera.resume()
    const hidden = () => { if (document.hidden) camera.persist() }
    // Capture before runtime's save handlers so an exit save contains the last input.
    window.addEventListener('beforeunload', camera.persist, true)
    window.addEventListener('pagehide', camera.persist, true)
    window.addEventListener('blur', camera.persist)
    document.addEventListener('visibilitychange', hidden, true)
    return () => {
      camera.dispose()
      window.removeEventListener('beforeunload', camera.persist, true)
      window.removeEventListener('pagehide', camera.persist, true)
      window.removeEventListener('blur', camera.persist)
      document.removeEventListener('visibilitychange', hidden, true)
    }
  }, [camera])
  return { view, camera, setView: camera.update }
}
