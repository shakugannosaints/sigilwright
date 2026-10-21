import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape, applyConstruct, cloneDoc, deleteShapes, renameShape, setGuide, updateShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'
import Decimal from 'break_eternity.js'

const SAVE_KEY = 'sigilwright.save.v1'
const storage = new Map<string, string>()
const write = vi.fn((key: string, value: string) => storage.set(key, value))
let runtime: typeof import('../src/ui/runtime')
let studio: typeof import('../src/ui/studio/studioStore')
let ui: typeof import('../src/ui/store')
let actions: typeof import('../src/ui/studio/Studio')
let reforge: typeof import('../src/ui/shell/reforge')
let tools: typeof import('../src/ui/studio/Tools')
const saved = () => deserialize(storage.get(SAVE_KEY)!)
const canvas = () => studio.useStudio.getState()
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.7, rot: 0 }).doc

beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: write, removeItem: (key: string) => storage.delete(key) })
  runtime = await import('../src/ui/runtime')
  studio = await import('../src/ui/studio/studioStore')
  ui = await import('../src/ui/store')
  actions = await import('../src/ui/studio/Studio')
  reforge = await import('../src/ui/shell/reforge')
  tools = await import('../src/ui/studio/Tools')
})
beforeEach(() => {
  runtime.replaceGame(new Game())
  canvas().load()
  canvas().setGuideVisibility(true)
  ui.useUI.setState({ toasts: [], modal: null })
  write.mockClear()
})
afterAll(() => { vi.unstubAllGlobals() })

it.each([false, true])('the bulk unlock command closes previews and pauses only an unused editor, placed=%s', placed => {
  const g = runtime.game, id = g.createDesign('当前阵图', triangle())
  if (placed) g.state.blueprint.nodes.push({ id: 'placed', type: 'sigil', design: id, x: 0, y: 0 })
  canvas().load(id)
  ui.useUI.getState().setSettings({ sigilPreviews: true })
  expect(tools.runStudioTestCode(' WHOSYOURDADDY ')).toBe(true)
  expect(ui.useUI.getState().settings.sigilPreviews).toBe(false)
  expect(canvas().solveEnabled).toBe(placed)
  expect(saved().designs[id].unresolved).toBe(placed ? undefined : true)
  expect(saved().studioDraft?.solveEnabled).toBe(placed)
  expect(JSON.parse(storage.get('sigilwright.settings.v1')!).sigilPreviews).toBe(false)
})

it('does not change preview or editor settings for an unrecognized command', () => {
  ui.useUI.getState().setSettings({ sigilPreviews: true })
  canvas().set({ solveEnabled: true })
  expect(tools.runStudioTestCode('whosyourdaddy extra')).toBe(false)
  expect(ui.useUI.getState().settings.sigilPreviews).toBe(true)
  expect(canvas().solveEnabled).toBe(true)
})

describe('editor design management and reforge shortcut', () => {
  it.each([false, true])('keeps an unchanged published amplifier solved when saving with preview enabled=%s', enabled => {
    const g = runtime.game, doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .7 }).doc
    g.state.research.push('r.amplifier'); g.invalidate()
    const id = g.createDesign('增幅阵', doc), instance = g.addNode('sigil', 0, 0, id)!
    canvas().load(id); canvas().set({ solveEnabled: enabled, solveReady: false })
    const revision = g.state.designs[id].rev, analyze = vi.spyOn(g, 'analyzeDoc'), worker = vi.fn()
    const toast = vi.spyOn(ui.useUI.getState(), 'toast').mockImplementation(() => {})
    vi.stubGlobal('Worker', worker)
    try {
      actions.saveCurrent()
      expect(g.state.designs[id].unresolved).toBeUndefined()
      expect(g.state.designs[id].rev).toBe(revision)
      expect(g.generatorEnabled(g.state.blueprint.nodes.find(n => n.id === instance)!)).toBe(true)
      expect(canvas().solveEnabled).toBe(enabled)
      expect(analyze).not.toHaveBeenCalled(); expect(worker).not.toHaveBeenCalled()
    } finally { analyze.mockRestore(); toast.mockRestore(); vi.stubGlobal('Worker', undefined) }
  })

  it('checks coloring permission for tool entry and restored drafts while retaining saved colors', () => {
    canvas().setTool('paint')
    expect(canvas().tool).not.toBe('paint')
    const doc=triangle();doc.shapes[0].paint=[{from:0,to:1,color:'fire',strength:1}]
    const draft={name:'Existing colors',doc,editor:{tool:'paint'}}
    runtime.game.state.studioDraft=draft
    canvas().load(undefined,{resume:true})
    expect(canvas().tool).toBe('select')
    expect(canvas().doc.shapes[0].paint).toEqual(doc.shapes[0].paint)
    runtime.game.state.research.push('r.coating.entry');runtime.game.invalidate()
    canvas().setTool('paint')
    expect(canvas().tool).toBe('paint')
    expect(canvas().doc.shapes[0].paint).toEqual(doc.shapes[0].paint)
  })

  it('persists the solve switch and saves paused drawings without invoking analysis', () => {
    canvas().set({ solveEnabled: false })
    canvas().commit(triangle())
    const analyze = vi.spyOn(runtime.game, 'analyzeDoc'), worker = vi.fn()
    const toast = vi.spyOn(ui.useUI.getState(), 'toast').mockImplementation(() => {})
    vi.stubGlobal('Worker', worker)
    try {
      actions.saveCurrent()
      const id = canvas().designId!
      expect(runtime.game.state.designs[id].unresolved).toBe(true)
      expect(saved().studioDraft?.solveEnabled).toBe(false)
      expect(analyze).not.toHaveBeenCalled()
      expect(worker).not.toHaveBeenCalled()
      canvas().load(id)
      expect(canvas().solveEnabled).toBe(false)
      canvas().set({ solveEnabled: true })
      expect(saved().studioDraft?.solveEnabled).toBe(true)
      expect(canvas().solveReady).toBe(false)
    } finally { analyze.mockRestore(); toast.mockRestore(); vi.stubGlobal('Worker', undefined) }
  })

  it('saves a still-pending preview as unsolved without starting a second Worker', () => {
    canvas().commit(triangle())
    canvas().set({ solveEnabled: true, solveReady: false })
    const analyze = vi.spyOn(runtime.game, 'analyzeDoc'), worker = vi.fn()
    const toast = vi.spyOn(ui.useUI.getState(), 'toast').mockImplementation(() => {})
    vi.stubGlobal('Worker', worker)
    try {
      actions.saveCurrent()
      expect(runtime.game.state.designs[canvas().designId!].unresolved).toBe(true)
      expect(analyze).not.toHaveBeenCalled()
      expect(worker).not.toHaveBeenCalled()
    } finally { analyze.mockRestore(); toast.mockRestore(); vi.stubGlobal('Worker', undefined) }
  })

  it('saves and undoes primitive names while core inspection changes only UI state', () => {
    canvas().commit(triangle(), ['s1'])
    const doc = canvas().doc, before = serialize(runtime.game.state), history = canvas().undo
    canvas().locateCore('core:test'); canvas().set({ coreHover: 'core:test' })
    expect(canvas().doc).toBe(doc); expect(canvas().undo).toBe(history)
    expect(serialize(runtime.game.state)).toBe(before)
    canvas().select(['s1']); expect(canvas().coreTarget).toBeUndefined()
    canvas().commit(renameShape(doc, 's1', '主核'))
    expect(saved().studioDraft!.doc.shapes[0].name).toBe('主核')
    canvas().undoAct(); expect(canvas().doc.shapes[0].name).toBeUndefined()
    canvas().redoAct(); expect(canvas().doc.shapes[0].name).toBe('主核')
  })
  it('hides guides as a display preference without changing saved geometry or edit history', () => {
    const doc = addShape(triangle(), 'circle', { cx: .4, cy: 0, r: .2 }, { guide: true }).doc
    canvas().commit(doc, doc.shapes.map(s => s.id))
    const before = canvas(), stored = storage.get(SAVE_KEY), draft = runtime.game.state.studioDraft
    write.mockClear()
    canvas().setGuideVisibility(false)
    expect(canvas().doc).toBe(before.doc)
    expect(canvas().selection).toEqual([doc.shapes[0].id])
    expect(canvas().undo).toBe(before.undo)
    expect(canvas().redo).toBe(before.redo)
    expect(runtime.game.state.studioDraft).toBe(draft)
    expect(storage.get(SAVE_KEY)).toBe(stored)
    expect(write).not.toHaveBeenCalled()
    canvas().select(doc.shapes.map(s => s.id))
    expect(canvas().selection).toEqual([doc.shapes[0].id])
    canvas().setGuideVisibility(true)
    canvas().select(doc.shapes.map(s => s.id))
    expect(canvas().selection).toHaveLength(2)
    expect(canvas().doc).toBe(before.doc)
  })
  it('keeps newly drawn hidden guides and their undo while preventing hidden selections', () => {
    canvas().commit(triangle(), [])
    canvas().setGuideVisibility(false)
    const added = addShape(canvas().doc, 'circle', { cx: .3, cy: .2, r: .25 }, { guide: true })
    canvas().commit(added.doc, [added.id])
    expect(canvas().doc.shapes).toHaveLength(2)
    expect(canvas().selection).toEqual([])
    canvas().undoAct()
    expect(canvas().doc.shapes).toHaveLength(1)
    expect(canvas().showGuides).toBe(false)
    canvas().redoAct()
    expect(canvas().doc.shapes[1].guide).toBe(true)
    expect(canvas().showGuides).toBe(false)
    canvas().setGuideVisibility(true)
    canvas().select([added.id])
    expect(canvas().selection).toEqual([added.id])
  })
  it('lists direct dependent designs once and preserves their references after deletion', () => {
    const child = runtime.game.createDesign('子阵', triangle())
    const did = Number(child.slice(1))
    let parentDoc = addShape(triangle(), 'sub', { did, cx: 0, cy: 0, r: .2, rot: 0 }).doc
    parentDoc = addShape(parentDoc, 'sub', { did, cx: .3, cy: 0, r: .2, rot: 0 }, { guide: true }).doc
    const parent = runtime.game.createDesign('母阵', parentDoc)
    const outer = runtime.game.createDesign('外层', addShape(triangle(), 'sub', { did: Number(parent.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc)
    expect(runtime.game.designDependents(child)).toEqual([{ id: parent, name: '母阵', count: 2 }])
    const before = runtime.game.state.designs[parent].doc
    actions.deleteStudioDesign(child)
    const modal = ui.useUI.getState().modal
    if (modal?.kind !== 'confirm') throw new Error('Missing confirmation')
    expect(modal.deleteDesignId).toBe(child)
    expect(runtime.game.state.designs[child]).toBeDefined()
    modal.onConfirm()
    expect(runtime.game.state.designs[child]).toBeUndefined()
    expect(runtime.game.state.designs[parent].doc).toBe(before)
    expect(runtime.game.state.designs[outer]).toBeDefined()
    expect(runtime.game.designDependents(child)).toHaveLength(1)
  })
  it('deletes the current design and all its instances only after confirmation', () => {
    const id = runtime.game.createDesign('原阵', triangle())
    runtime.game.setBlueprint({ nodes: [{ id: 'placed', type: 'sigil', design: id, x: 0, y: 0 }], links: [] })
    canvas().load(id)
    canvas().commit({ ...canvas().doc, ins: { text: 'ABC' } })
    actions.deleteStudioDesign(id)
    expect(runtime.game.state.designs[id]).toBeDefined()
    expect(canvas().doc.ins?.text).toBe('ABC')
    const modal = ui.useUI.getState().modal
    expect(modal?.kind).toBe('confirm')
    if (modal?.kind !== 'confirm') throw new Error('Missing confirmation')
    expect(modal.bodyKey).toBe('studio.delete.body')
    expect(modal.deleteDesignId).toBe(id)
    modal.onConfirm()
    expect(runtime.game.state.designs[id]).toBeUndefined()
    expect(runtime.game.state.blueprint.nodes).toEqual([])
    expect(canvas().designId).toBeUndefined()
    expect(canvas().doc.shapes).toEqual([])
    expect(canvas().undo).toEqual([])
    expect(ui.useUI.getState().view).toBe('studio')
    expect(saved().studioDraft?.designId).toBeUndefined()
  })
  it('deleting a library design preserves the other design being edited', () => {
    const current = runtime.game.createDesign('正在编辑', triangle())
    const other = runtime.game.createDesign('待删', triangle())
    canvas().load(current)
    canvas().commit({ ...canvas().doc, ins: { text: 'XYZ' } })
    const doc = canvas().doc
    actions.deleteStudioDesign(other)
    const modal = ui.useUI.getState().modal
    if (modal?.kind !== 'confirm') throw new Error('Missing confirmation')
    modal.onConfirm()
    expect(canvas().doc).toBe(doc)
    expect(canvas().designId).toBe(current)
  })
  it('copies the complete latest draft and keeps the original saved design', () => {
    const original = runtime.game.createDesign('原阵', triangle())
    canvas().load(original)
    canvas().commit({ ...canvas().doc, ins: { text: 'ABC' } })
    actions.copyStudioDesign()
    const copy = canvas().designId!
    expect(copy).not.toBe(original)
    expect(runtime.game.state.designs[copy].doc.ins?.text).toBe('ABC')
    expect(runtime.game.state.designs[original].doc.ins).toBeUndefined()
    expect(studio.isDirty(canvas())).toBe(false)
    expect(ui.useUI.getState().studioDesign).toBe(copy)
  })
  it('preserves the original referenced design when duplicating a self-referencing design', () => {
    runtime.game.state.ward = 4
    runtime.game.state.research = ['r.sub', 'r.sub.cycle']
    runtime.game.invalidate()
    const original = runtime.game.createDesign('A', triangle())
    const doc = addShape(triangle(), 'sub', { cx: 0, cy: 0, r: .4, rot: 0, did: Number(original.slice(1)) }).doc
    runtime.game.saveDesign(original, doc)
    canvas().load(original)
    actions.copyStudioDesign()
    const copy = canvas().designId!
    expect(copy).not.toBe(original)
    expect(runtime.game.state.designs[copy].doc.shapes.find(s => s.prim === 'sub')?.p.did).toBe(Number(original.slice(1)))
    expect(runtime.game.state.designs[original].doc.shapes.find(s => s.prim === 'sub')?.p.did).toBe(Number(original.slice(1)))
  })
  it('preserves the geometry array through inscription input, commit, undo and redo', () => {
    canvas().commit(triangle())
    const shapes = canvas().doc.shapes
    canvas().snapshot()
    for (const text of ['A', 'AB', 'ABC']) {
      canvas().live({ ...canvas().doc, ins: { text } }, true)
      expect(canvas().doc.shapes).toBe(shapes)
    }
    canvas().commit(canvas().doc)
    expect(canvas().doc.shapes).toBe(shapes)
    canvas().undoAct()
    expect(canvas().doc.shapes).toBe(shapes)
    expect(canvas().doc.ins).toBeUndefined()
    canvas().redoAct()
    expect(canvas().doc.shapes).toBe(shapes)
    expect(canvas().doc.ins?.text).toBe('ABC')
  })
  it('reforges through standard confirmation and stays in the blueprint', () => {
    runtime.game.state.run.manaTotal = new Decimal(1e10)
    ui.useUI.setState({ view: 'blueprint' })
    const gain = runtime.game.reforgeGain()
    const before = runtime.game.state.res.stardust
    reforge.requestReforge()
    expect(runtime.game.state.life.reforges).toBe(0)
    const modal = ui.useUI.getState().modal
    if (modal?.kind !== 'confirm') throw new Error('Missing confirmation')
    expect(modal.titleKey).toBe('reforge.confirm.title')
    modal.onConfirm()
    expect(runtime.game.state.res.stardust.eq(before.add(gain))).toBe(true)
    expect(runtime.game.state.life.reforges).toBe(1)
    expect(ui.useUI.getState().view).toBe('blueprint')
  })
  it('does not open a reset confirmation before reforge is available', () => {
    reforge.requestReforge()
    expect(ui.useUI.getState().modal).toBeNull()
  })
})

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

  it('writes names immediately and coalesces inscription input before blur', () => {
    vi.useFakeTimers()
    try {
      canvas().commit(triangle())
      canvas().set({ name: '正在画的' })
      expect(saved().studioDraft?.name).toBe('正在画的')
      canvas().set({ name: '' })
      expect(saved().studioDraft?.name).toBe('')
      canvas().snapshot()
      write.mockClear()
      for (const text of ['s', 'so', 'sol']) {
        canvas().live({ ...canvas().doc, ins: { text, layout: 'ring', start: 30, size: 1.1, offset: 0.02 } }, true)
        expect(runtime.game.state.studioDraft?.doc.ins?.text).toBe(text)
      }
      expect(write).not.toHaveBeenCalled()
      vi.advanceTimersByTime(300)
      expect(write).toHaveBeenCalledTimes(1)
      expect(saved().studioDraft?.doc.ins?.text).toBe('sol')
      canvas().commit(canvas().doc)
      canvas().undoAct()
      expect(saved().studioDraft?.doc.ins).toBeUndefined()
      expect(ui.useUI.getState().toasts).toEqual([])
    } finally { vi.useRealTimers() }
  })

  it('flushes live text on immediate commit and does not write again after replacing the game', () => {
    vi.useFakeTimers()
    try {
      canvas().live({ ...canvas().doc, ins: { text: 'ABC' } }, true)
      expect(write).not.toHaveBeenCalled()
      canvas().commit(canvas().doc)
      expect(saved().studioDraft?.doc.ins?.text).toBe('ABC')
      expect(write).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(350)
      expect(write).toHaveBeenCalledTimes(1)
      canvas().live({ ...canvas().doc, ins: { text: 'XYZ' } }, true)
      // Runtime exit/export reads the live draft before its delayed write.
      expect(importSave(exportSave(runtime.game.state)).studioDraft?.doc.ins?.text).toBe('XYZ')
      runtime.saveNow()
      expect(saved().studioDraft?.doc.ins?.text).toBe('XYZ')
      runtime.replaceGame(new Game())
      write.mockClear()
      vi.advanceTimersByTime(2500)
      expect(write).not.toHaveBeenCalled()
      expect(runtime.game.state.studioDraft?.doc.ins).toBeUndefined()
    } finally { vi.useRealTimers() }
  })

  it('bounds persistence delay during uninterrupted typing', () => {
    vi.useFakeTimers()
    try {
      for (let i = 0; i < 20; i++) {
        canvas().live({ ...canvas().doc, ins: { text: 'A'.repeat(i + 1) } }, true)
        vi.advanceTimersByTime(100)
      }
      expect(write).toHaveBeenCalledTimes(1)
      expect(saved().studioDraft?.doc.ins?.text).toBe('A'.repeat(20))
    } finally { vi.useRealTimers() }
  })

  it('coalesces editing preferences without saving transient previews or no-op geometry', () => {
    vi.useFakeTimers()
    try {
    canvas().commit(triangle())
    write.mockClear()
    canvas().select(['s1'])
    canvas().setTool('circle')
    canvas().set({ snap: false, focusShapes: ['s1'], preview: { doc: emptyDoc(), ids: [] } })
    canvas().set({ name: canvas().name })
    canvas().commit(cloneDoc(canvas().doc))
    expect(write).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    expect(write).toHaveBeenCalledTimes(1)
    const draft = saved().studioDraft!
    expect(draft.doc).toEqual(triangle())
    expect(draft.editor?.tool).toBe('circle')
    expect(draft.editor?.snap).toBe(false)
    expect(Object.keys(JSON.parse(storage.get(SAVE_KEY)!).studioDraft).sort()).toEqual(['doc', 'editor', 'name', 'solveEnabled'])
    runtime.replaceGame(new Game(saved()))
    expect(canvas().tool).toBe('circle'); expect(canvas().snap).toBe(false)
    expect(canvas().preview).toBeUndefined()
    } finally { vi.useRealTimers() }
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
