import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape, applyConstruct, cloneDoc, deleteShapes, setGuide, updateShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'

const SAVE_KEY = 'sigilwright.save.v1'
const storage = new Map<string, string>()
const write = vi.fn((key: string, value: string) => storage.set(key, value))
let runtime: typeof import('../src/ui/runtime')
let studio: typeof import('../src/ui/studio/studioStore')
let ui: typeof import('../src/ui/store')
const saved = () => deserialize(storage.get(SAVE_KEY)!)
const canvas = () => studio.useStudio.getState()
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.7, rot: 0 }).doc

beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: write, removeItem: (key: string) => storage.delete(key) })
  runtime = await import('../src/ui/runtime')
  studio = await import('../src/ui/studio/studioStore')
  ui = await import('../src/ui/store')
})
beforeEach(() => {
  runtime.replaceGame(new Game())
  canvas().load()
  ui.useUI.setState({ toasts: [], modal: null })
  write.mockClear()
})
afterAll(() => { vi.unstubAllGlobals() })

describe('quiet per-operation draft saves', () => {
  it('writes every drawing operation immediately, including bindings, guides and numbering', () => {
    canvas().commit(triangle())
    expect(saved().studioDraft?.doc.shapes).toHaveLength(1)
    const derived = applyConstruct(canvas().doc, 's1', 'rotate', { n: 3 }).doc
    canvas().commit(setGuide(derived, ['s2'], true))
    expect(saved().studioDraft?.doc).toEqual(JSON.parse(JSON.stringify(canvas().doc)))
    expect(saved().studioDraft?.doc.shapes[1]).toMatchObject({ guide: true, bind: { construct: 'rotate', source: 's1', args: { angle: 2 * Math.PI / 3, px: 0, py: 0 } } })
    expect(write).toHaveBeenCalledTimes(2)
    expect(runtime.game.state.designOrder).toEqual([])
    expect(runtime.game.state.life.designsSaved).toBe(0)
    expect(studio.isDirty(canvas())).toBe(true)
    expect(ui.useUI.getState().toasts).toEqual([])
  })

  it('saves a completed drag once, and writes undo, redo and deletion immediately', () => {
    canvas().commit(triangle())
    write.mockClear()
    const original = canvas().doc
    canvas().snapshot()
    for (let i = 1; i <= 20; i++) canvas().live(updateShape(original, 's1', { ...original.shapes[0].p, cx: i / 10 }))
    expect(write).not.toHaveBeenCalled()
    expect(runtime.game.state.studioDraft?.doc.shapes[0].p.cx).toBe(2)
    expect(saved().studioDraft?.doc.shapes[0].p.cx).toBe(0)
    canvas().commit(canvas().doc)
    expect(write).toHaveBeenCalledTimes(1)
    expect(saved().studioDraft?.doc.shapes[0].p.cx).toBe(2)
    canvas().undoAct()
    expect(saved().studioDraft?.doc.shapes[0].p.cx).toBe(0)
    canvas().redoAct()
    expect(saved().studioDraft?.doc.shapes[0].p.cx).toBe(2)
    canvas().commit(deleteShapes(canvas().doc, ['s1']))
    expect(saved().studioDraft?.doc.shapes).toEqual([])
    expect(write).toHaveBeenCalledTimes(4)
  })

  it('makes in-progress live content available to the ordinary save and save export', () => {
    canvas().commit(triangle())
    canvas().snapshot()
    canvas().live(updateShape(canvas().doc, 's1', { cx: 0.2, cy: -0.1, R: 0.4, rot: 0.3 }))
    const exported = importSave(exportSave(runtime.game.state))
    expect(exported.studioDraft?.doc).toEqual(JSON.parse(JSON.stringify(canvas().doc)))
    runtime.saveNow()
    expect(saved().studioDraft?.doc).toEqual(exported.studioDraft?.doc)
  })

  it('writes each name and inscription input, including input before blur', () => {
    canvas().commit(triangle())
    canvas().set({ name: '正在画的' })
    expect(saved().studioDraft?.name).toBe('正在画的')
    canvas().set({ name: '' })
    expect(saved().studioDraft?.name).toBe('')
    canvas().snapshot()
    for (const text of ['s', 'so', 'sol']) {
      canvas().live({ ...canvas().doc, ins: { text, layout: 'ring', start: 30, size: 1.1, offset: 0.02 } }, true)
      expect(saved().studioDraft?.doc.ins?.text).toBe(text)
    }
    canvas().commit(canvas().doc)
    canvas().undoAct()
    expect(saved().studioDraft?.doc.ins).toBeUndefined()
    expect(ui.useUI.getState().toasts).toEqual([])
  })

  it('ignores selection, tool settings, transient previews and no-op edits', () => {
    canvas().commit(triangle())
    write.mockClear()
    canvas().select(['s1'])
    canvas().setTool('circle')
    canvas().set({ snap: false, focusShapes: ['s1'], preview: { doc: emptyDoc(), ids: [] } })
    canvas().set({ name: canvas().name })
    canvas().commit(cloneDoc(canvas().doc))
    expect(write).not.toHaveBeenCalled()
    expect(Object.keys(JSON.parse(storage.get(SAVE_KEY)!).studioDraft).sort()).toEqual(['doc', 'name'])
  })
})

describe('draft restoration and library boundaries', () => {
  it('restores an unpublished draft and trial from a saved game', () => {
    canvas().set({ name: '未完成的法阵', trial: 't.single' })
    canvas().commit(triangle())
    const draft = saved().studioDraft
    runtime.replaceGame(new Game(saved()))
    expect(canvas().doc).toEqual(draft!.doc)
    expect(canvas().name).toBe(draft!.name)
    expect(canvas().trial).toBe('t.single')
    expect(canvas().designId).toBeUndefined()
    expect(studio.isDirty(canvas())).toBe(true)
    expect(canvas().undo).toEqual([])
    expect(runtime.game.state.designOrder).toEqual([])
  })

  it('restores edits to an existing design without changing the published design', () => {
    const id = runtime.game.createDesign('已存法阵', triangle())
    canvas().load(id)
    const published = JSON.parse(JSON.stringify(runtime.game.state.designs[id]))
    canvas().set({ name: '新的名字' })
    canvas().commit(updateShape(canvas().doc, 's1', { ...canvas().doc.shapes[0].p, R: 0.3 }))
    runtime.replaceGame(new Game(importSave(exportSave(runtime.game.state))))
    expect(canvas().designId).toBe(id)
    expect(canvas().doc.shapes[0].p.R).toBe(0.3)
    expect(canvas().name).toBe('新的名字')
    expect(studio.isDirty(canvas())).toBe(true)
    expect(JSON.parse(JSON.stringify(runtime.game.state.designs[id]))).toEqual(published)
    canvas().commit(updateShape(canvas().doc, 's1', { ...canvas().doc.shapes[0].p, R: 0.5 }))
    runtime.game.saveDesign(id, canvas().doc, canvas().name)
    canvas().markSaved(id, canvas().name)
    expect(saved().designs[id].doc.shapes[0].p.R).toBe(0.5)
    expect(studio.isDirty(canvas())).toBe(false)
    canvas().undoAct()
    expect(studio.isDirty(canvas())).toBe(true)
    expect(runtime.game.state.designs[id].doc.shapes[0].p.R).toBe(0.5)
  })

  it('keeps an intentionally cleared draft empty after loading', () => {
    canvas().commit(triangle())
    canvas().commit(emptyDoc())
    runtime.replaceGame(new Game(saved()))
    expect(canvas().doc).toEqual(emptyDoc())
  })

  it('distinguishes resuming a draft from explicitly opening a new canvas', () => {
    canvas().set({ name: '待继续' })
    canvas().commit(triangle())
    ui.useUI.getState().resumeStudio()
    expect(ui.useUI.getState().studioResume).toBe(true)
    canvas().load(undefined, { resume: true })
    expect(canvas().doc.shapes).toHaveLength(1)
    expect(canvas().name).toBe('待继续')
    ui.useUI.getState().openStudio()
    expect(ui.useUI.getState().studioResume).toBe(false)
    canvas().load()
    expect(saved().studioDraft?.doc).toEqual(emptyDoc())
    expect(canvas().name).not.toBe('待继续')
  })

  it('clears the previous game canvas and trial when importing a save without a draft', () => {
    canvas().set({ trial: 't.single' })
    canvas().commit(triangle())
    runtime.replaceGame(new Game(deserialize(serialize(new Game().state))))
    expect(canvas().doc).toEqual(emptyDoc())
    expect(canvas().trial).toBeUndefined()
    expect(saved().studioDraft).toBeUndefined()
    canvas().commit(addShape(canvas().doc, 'circle', { cx: 0, cy: 0, r: 0.5 }).doc)
    expect(saved().studioDraft?.doc.shapes[0].prim).toBe('circle')
    expect(saved().studioDraft?.trial).toBeUndefined()
  })
})

describe('draft save compatibility', () => {
  it('accepts old saves and restores a missing source as an unpublished draft', () => {
    const s = new Game().state
    expect(deserialize(serialize(s)).studioDraft).toBeUndefined()
    s.studioDraft = { designId: 'd.removed', name: '保留绘图', doc: triangle(), trial: 't.removed' }
    const back = importSave(exportSave(s))
    expect(back.studioDraft?.doc.shapes).toHaveLength(1)
    expect(back.studioDraft?.designId).toBeUndefined()
    expect(back.studioDraft?.trial).toBeUndefined()
    s.studioDraft.designId = 'constructor'
    expect(importSave(exportSave(s)).studioDraft?.designId).toBeUndefined()
  })

  it.each([null, { name: 'draft' }, { name: 'draft', doc: { shapes: [], nextSeq: 0 } }, { name: 'draft', doc: { shapes: [null], nextSeq: 2 } }, { name: 'draft', doc: { shapes: [{ id: 's1', seq: 1, prim: 'tri', p: null }], nextSeq: 2 } }])('drops invalid draft %j while preserving the rest of the save', draft => {
    const raw = JSON.parse(serialize(new Game().state))
    raw.studioDraft = draft
    raw.flags['test.saved'] = 1
    const back = deserialize(JSON.stringify(raw))
    expect(back.studioDraft).toBeUndefined()
    expect(back.flags['test.saved']).toBe(1)
  })
})
