import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'

const react = createRequire(import.meta.url).resolve('@xyflow/react')
const system = createRequire(react).resolve('@xyflow/system')
const { XYDrag } = await import(new URL('../esm/index.mjs', pathToFileURL(system)).href)

afterEach(() => vi.unstubAllGlobals())

function startDrag(touch = false) {
  const frames = new Map()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', fn => { frames.set(++id, fn); return id })
  vi.stubGlobal('cancelAnimationFrame', key => frames.delete(key))
  function frame() {
    const [[key, fn]] = frames
    frames.delete(key)
    return fn()
  }

  // D3 listens on the window for mouse drags and on the node for touch drags.
  const view = new EventTarget(), pane = new EventTarget(), el = new EventTarget()
  view.document = { documentElement: { style: {} } }
  pane.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 1200, height: 800 })
  pane.clientLeft = pane.clientTop = 0
  Object.assign(el, { parentNode: pane, ontouchstart: null, style: { setProperty() {} } })
  const position = { x: 390, y: 340 }
  const node = { id: 'n', position, measured: { width: 180, height: 80 },
    internals: { positionAbsolute: { ...position }, userNode: { id: 'n' } } }
  const store = { nodeLookup: new Map([[node.id, node]]), domNode: pane, nodeDragThreshold: 3,
    transform: [0, 0, 1], snapGrid: [28, 28], nodesDraggable: true, selectNodesOnDrag: true,
    autoPanOnNodeDrag: true, autoPanSpeed: 15, panBy: vi.fn(async () => true), updateNodePositions: vi.fn() }
  const drag = XYDrag({ getStoreItems: () => store })
  drag.update({ domNode: el, isSelectable: true, nodeId: node.id })
  function send(type, clientX, multi = false) {
    const point = { clientX, clientY: 388, identifier: 1 }
    const touches = multi ? [point, { ...point, identifier: 2 }] : [point]
    const data = touch ? { touches: type === 'touchend' ? [] : touches, changedTouches: [point] } : point
    const target = touch || type === 'mousedown' ? el : view
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { view, button: 0, ...data }))
  }
  const move = (x, multi) => send(touch ? 'touchmove' : 'mousemove', x, multi)
  const release = () => send(touch ? 'touchend' : 'mouseup', 451)
  send(touch ? 'touchstart' : 'mousedown', 420)
  move(430) // Cross the drag threshold before starting the auto-pan loop.
  move(448)
  expect(frames.size).toBe(1)
  return { frames, frame, store, drag, move, release }
}

it.each(['release', 'delete', 'unmount', 'multitouch'])('stops blueprint auto-pan on %s', reason => {
  const { frames, drag, store, move, release } = startDrag(reason === 'multitouch')
  if (reason === 'delete') { store.nodeLookup.clear(); move(451) }
  if (reason === 'multitouch') move(451, true)
  if (reason === 'unmount') drag.destroy()
  else release()
  expect(frames.size).toBe(0)
})

it('continues panning near the edge until release', async () => {
  const { frames, frame, store, move, release } = startDrag()
  move(1198)
  await frame()
  expect(store.panBy).toHaveBeenCalledTimes(1)
  expect(frames.size).toBe(1)
  release()
  expect(frames.size).toBe(0)
})

it('does not restart auto-pan when a pending pan completes after release', async () => {
  const { frames, frame, store, move, release } = startDrag()
  let finishPan
  store.panBy.mockImplementationOnce(() => new Promise(resolve => { finishPan = resolve }))
  move(1198)
  const pending = frame()
  release()
  finishPan(true)
  await pending
  expect(frames.size).toBe(0)
})
