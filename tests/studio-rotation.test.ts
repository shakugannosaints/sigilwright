import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { addShape, shapesFrame } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { combineSelection, selectionMode } from '../src/ui/studio/selection'

let store: typeof import('../src/ui/studio/studioStore').useStudio
let actions: typeof import('../src/ui/studio/actions')
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  store = (await import('../src/ui/studio/studioStore')).useStudio
  actions = await import('../src/ui/studio/actions')
})
beforeEach(() => {
  store.getState().load()
  const a = addShape(emptyDoc(), 'ray', { x: .2, y: .1, a: 0 })
  const b = addShape(a.doc, 'ray', { x: .4, y: .3, a: .3 })
  store.getState().commit(b.doc, b.doc.shapes.map(s => s.id))
})
describe('selection and rotation workflow', () => {
  it('adds without toggling, subtracts hits, and gives Alt precedence', () => {
    expect(combineSelection(['a'], ['a', 'b'], 'add')).toEqual(['a', 'b'])
    expect(combineSelection(['a', 'b'], ['a', 'c'], 'subtract')).toEqual(['b'])
    expect(combineSelection(['a'], [], 'add')).toEqual(['a'])
    expect(combineSelection(['a'], [], 'subtract')).toEqual(['a'])
    expect(combineSelection(['a'], ['b'], 'replace')).toEqual(['b'])
    expect(selectionMode({ shiftKey: true, altKey: true })).toBe('subtract')
  })
  it('keeps a selection on entry and requires confirmation when entered empty', () => {
    const s = store.getState(), ids = s.selection
    s.setTool('rotate')
    expect(store.getState().selection).toEqual(ids)
    expect(store.getState().rotationPhase).toBe('turn')
    expect(store.getState().rotationCenter).toEqual(shapesFrame(s.doc, ids, 1e-6)?.c)
    s.select([]); s.setTool('rotate'); s.confirmRotation()
    expect(store.getState().rotationPhase).toBe('select')
    s.select(ids); s.confirmRotation()
    expect(store.getState().rotationPhase).toBe('turn')
  })
  it('waits for a center, retains it through turns, and restores geometry on undo', () => {
    store.getState().setTool('rotate')
    const original = store.getState().doc
    store.getState().chooseRotationCenter(); store.getState().confirmRotation()
    expect(store.getState().rotationPhase).toBe('center')
    actions.runEditAction('turnLeft')
    expect(store.getState().doc).toBe(original)
    const pivot = { x: -.25, y: .5 }
    store.getState().set({ rotationCandidate: pivot }); store.getState().confirmRotation()
    actions.runEditAction('turnLeft'); actions.runEditAction('turnRight')
    expect(store.getState().rotationCenter).toEqual(pivot)
    for (let i = 0; i < original.shapes.length; i++) {
      for (const key of ['x', 'y', 'a']) expect(store.getState().doc.shapes[i].p[key]).toBeCloseTo(original.shapes[i].p[key], 10)
    }
    store.getState().undoAct(); store.getState().undoAct()
    expect(store.getState().doc).toEqual(original)
    expect(store.getState().rotationCenter).toEqual(pivot)
  })
  it('cancels center choice and walks back through selection without clearing it', () => {
    store.getState().setTool('rotate')
    const c = store.getState().rotationCenter, ids = store.getState().selection
    store.getState().chooseRotationCenter(); store.getState().set({ rotationCandidate: { x: 9, y: 9 } })
    store.getState().backRotation()
    expect(store.getState().rotationCenter).toEqual(c)
    expect(store.getState().rotationCandidate).toBeUndefined()
    store.getState().backRotation()
    expect(store.getState().rotationPhase).toBe('select')
    expect(store.getState().selection).toEqual(ids)
    store.getState().backRotation()
    expect(store.getState().tool).toBe('select')
  })
  it('resets a custom pivot only when the selection changes or reset is requested', () => {
    store.getState().setTool('rotate')
    store.getState().set({ rotationCenter: { x: 8, y: 9 } })
    store.getState().select([...store.getState().selection])
    expect(store.getState().rotationCenter).toEqual({ x: 8, y: 9 })
    store.getState().resetRotationCenter()
    expect(store.getState().rotationCenter).toEqual(shapesFrame(store.getState().doc, store.getState().selection, 1e-6)?.c)
    store.getState().select([store.getState().selection[0]])
    expect(store.getState().rotationCenter).toBeUndefined()
    expect(store.getState().rotationPhase).toBe('select')
    store.getState().confirmRotation()
    expect(store.getState().rotationPhase).toBe('turn')
  })
  it('discards an unconfirmed center when switching tools', () => {
    store.getState().setTool('rotate')
    const c = store.getState().rotationCenter
    store.getState().chooseRotationCenter()
    store.getState().set({ rotationCandidate: { x: 9, y: 9 } })
    store.getState().setTool('select'); store.getState().setTool('rotate')
    expect(store.getState().rotationCandidate).toBeUndefined()
    expect(store.getState().rotationCenter).toEqual(c)
  })
  it('coalesces held turns about a custom center into one undo operation', () => {
    store.getState().setTool('rotate')
    store.getState().set({ rotationCenter: { x: -.5, y: .7 } })
    const s = store.getState()
    s.snapshot()
    for (let i = 0; i < 4; i++) actions.runEditAction('turnLeft', true, true)
    actions.finishLiveEdit()
    expect(store.getState().undo.length).toBe(s.undo.length + 1)
    store.getState().undoAct()
    expect(store.getState().doc).toEqual(s.doc)
    expect(store.getState().rotationCenter).toEqual({ x: -.5, y: .7 })
  })
})
