import { expect, it, vi, afterEach } from 'vitest'
import { FrameCamera, type CameraView } from '../src/ui/studio/camera'

afterEach(() => vi.useRealTimers())
function setup() {
  vi.useFakeTimers()
  let seq = 0
  const frames = new Map<number, () => void>(), all: (() => void)[] = [], display = vi.fn(), save = vi.fn()
  const camera = new FrameCamera({ zoom: 1, px: 0, py: 0 }, display, save, {
    frame: run => { const id = ++seq; frames.set(id, run); all.push(run); return id }, cancelFrame: id => { frames.delete(id) },
    later: (run, ms) => setTimeout(run, ms) as unknown as number, cancelLater: id => clearTimeout(id),
  })
  return { camera, display, save, frames, all, frame() { const pending = [...frames.values()]; frames.clear(); pending.forEach(run => run()) } }
}
const wheel = (v: CameraView, delta: number, x: number, y: number) => {
  const zoom = Math.min(12, Math.max(.35, v.zoom * Math.exp(-delta * .0015))), k = zoom / v.zoom
  return { zoom, px: v.px + (x - v.px) * (1 - k), py: v.py + (y - v.py) * (1 - k) }
}
it('retains every ordered input and changing anchor while committing at most once per scheduled frame', () => {
  const x = setup(); let expected = x.camera.current
  for (let i = 0; i < 180; i++) {
    const delta = i < 60 ? -90 : i < 150 ? 90 : -90, mx = 100 + i, my = 40 - i
    expected = wheel(expected, delta, mx, my)
    x.camera.update(v => wheel(v, delta, mx, my))
    expect(x.camera.current).toEqual(expected)
  }
  expect(x.frames.size).toBe(1); expect(x.display).not.toHaveBeenCalled(); expect(x.save).not.toHaveBeenCalled()
  x.frame(); expect(x.display).toHaveBeenCalledExactlyOnceWith(expected)
  expect(x.camera.pending).toBe(false); x.camera.dispose()
})
it('preserves the world anchor and does not schedule a no-op at the zoom limit', () => {
  const x = setup(), center = { x: 83, y: -57 }, before = x.camera.current
  x.camera.update(v => wheel(v, -200, center.x, center.y)); const after = x.camera.current
  expect((center.x - after.px) / after.zoom).toBeCloseTo((center.x - before.px) / before.zoom, 12)
  expect((center.y - after.py) / after.zoom).toBeCloseTo((center.y - before.py) / before.zoom, 12)
  x.camera.update({ zoom: 12, px: 0, py: 0 }); x.frame(); x.display.mockClear()
  x.camera.update(v => wheel(v, -200, 0, 0)); expect(x.frames.size).toBe(0); expect(x.display).not.toHaveBeenCalled()
  x.camera.dispose()
})
it('flushes the latest camera before an edit and retires the old scheduled display', () => {
  const x = setup(); x.camera.update(v => wheel(v, -80, 100, 50)); const next = x.camera.current
  expect(x.camera.pending).toBe(true); x.camera.flush()
  expect(x.frames.size).toBe(0); expect(x.display).toHaveBeenCalledExactlyOnceWith(next)
  x.frame(); expect(x.display).toHaveBeenCalledTimes(1); x.camera.dispose()
})
it('saves once after quiet input, with bounded checkpoints for a long gesture', () => {
  const x = setup()
  for (let i = 0; i < 30; i++) { x.camera.update(v => ({ ...v, px: v.px + 1 })); vi.advanceTimersByTime(50) }
  expect(x.save).toHaveBeenCalledTimes(1); expect(x.save.mock.calls[0][0].px).toBe(20)
  vi.advanceTimersByTime(220); expect(x.save).toHaveBeenCalledTimes(2); expect(x.save.mock.calls[1][0].px).toBe(30)
  x.camera.persist(); expect(x.save).toHaveBeenCalledTimes(2); x.camera.dispose(); expect(vi.getTimerCount()).toBe(0)
})
it('preserves the last input on exit and rejects late cancelled callbacks, including effect remount', () => {
  const x = setup(); x.camera.update(v => ({ ...v, py: 27 })); const late = x.all[0]
  x.camera.dispose(); expect(x.save).toHaveBeenCalledExactlyOnceWith(x.camera.current)
  late(); expect(x.display).not.toHaveBeenCalled(); expect(x.frames.size).toBe(0)
  x.camera.resume(); expect(x.display).toHaveBeenCalledExactlyOnceWith(x.camera.current)
  late(); expect(x.display).toHaveBeenCalledTimes(1)
  x.camera.update(v => ({ ...v, py: 31 })); x.frame(); expect(x.display).toHaveBeenCalledTimes(2); x.camera.dispose()
})
