import { beforeAll, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { addShape, applyConstruct, shapesFrame, transformShapes } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { xfReflect, xfRotate } from '../src/core/sigil/xf'
import { contour, sameContour } from '../src/core/geometry/contour'
import { symmetryGeometry, sameSubGeometry } from '../src/core/sigil/symmetry-geometry'
import { buildNestedDrawing } from '../src/ui/sigil/nested'
import { compose, IDENTITY } from '../src/ui/sigil/tile-plan'
import type { V2 } from '../src/core/math/vec'

let actions: typeof import('../src/ui/studio/actions')
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  actions = await import('../src/ui/studio/actions')
})

describe('fixed studio shortcuts', () => {
  it('keeps tool keys and browser modifier combinations separate from editing actions', () => {
    const key = (k: string, shiftKey = false, ctrlKey = false, altKey = false) => actions.editActionFor({ key: k, shiftKey, ctrlKey, altKey, metaKey: false })
    expect(key('x')).toBe('flipX')
    expect(key('X', true)).toBe('flipY')
    expect(key('x', false, true)).toBeUndefined()
    expect(key('s', false, true)).toBeUndefined()
    expect(key('r')).toBeUndefined()
    expect(key('c', false, false, true)).toBeUndefined()
    expect(actions.editActionFor({ key: '{', code: 'BracketLeft', shiftKey: true, ctrlKey: false, altKey: false, metaKey: false })).toBe('turnLeft')
  })
  it('reflects every ordinary primitive actual contour, and two reflections restore it', () => {
    for (const prim of R.primitives.all().filter(p => p.id !== 'sub')) {
      const p = prim.create({ x: .2, y: -.1 }, null, { defaultSize: .4, rot: .37 })
      const original = prim.geom(p), xf = xfReflect(.61, { x: -.1, y: .1 })
      const moved = prim.geom(prim.transform(p, xf))
      const expected = original.curves.map(c => c.t === 'circle' ? { ...c, c: xf.point(c.c) }
        : c.t === 'seg' ? { ...c, a: xf.point(c.a), b: xf.point(c.b) }
          : { ...c, o: xf.point(c.o), d: { x: xf.point({ x: c.o.x + c.d.x, y: c.o.y + c.d.y }).x - xf.point(c.o).x, y: xf.point({ x: c.o.x + c.d.x, y: c.o.y + c.d.y }).y - xf.point(c.o).y } })
      expect(sameContour(contour(moved.curves), contour(expected), 1e-7), prim.id).toBe(true)
      expect(sameContour(contour(prim.geom(prim.transform(prim.transform(p, xf), xf)).curves), contour(original.curves), 1e-7), prim.id).toBe(true)
    }
  })
  it('uses selection center for flips, and rotation and scale operations are reversible', () => {
    const d = addShape(emptyDoc(), 'spiral', { cx: .3, cy: .2, R: .4, rot: .3, q: 6, w: 1 }).doc
    const ids = d.shapes.map(s => s.id), frame = shapesFrame(d, ids)!
    const flipped = actions.editDocument(d, ids, 'flipX')
    expect(flipped.shapes[0].p.w).toBe(-1)
    expect(flipped.shapes[0].p).toEqual(transformShapes(d, ids, xfReflect(Math.PI / 2, frame.c)).shapes[0].p)
    let restored = actions.editDocument(actions.editDocument(d, ids, 'scaleUp'), ids, 'scaleDown')
    restored = actions.editDocument(actions.editDocument(restored, ids, 'turnLeft', true, frame.c), ids, 'turnRight', true, frame.c)
    expect(sameContour(contour(R.primitives.must('spiral').geom(restored.shapes[0].p).curves), contour(R.primitives.must('spiral').geom(d.shapes[0].p).curves), 1e-7)).toBe(true)
  })
  it('preserves valid bindings when a source and its incircle are flipped together', () => {
    const added = addShape(emptyDoc(), 'tri', { cx: .3, cy: .1, R: .4, rot: .2 })
    const linked = applyConstruct(added.doc, added.id, 'incircle')
    const flipped = actions.editDocument(linked.doc, linked.doc.shapes.map(s => s.id), 'flipY')
    expect(flipped.shapes[1].bind?.source).toBe(added.id)
  })
  it('coalesces held transforms and retains the pivot across key releases', async () => {
    const { useStudio } = await import('../src/ui/studio/studioStore')
    useStudio.getState().load()
    const doc = addShape(emptyDoc(), 'spiral', { cx: .3, cy: .2, R: .4, rot: .3, q: 6, w: 1 }).doc
    const selection = doc.shapes.map(s => s.id)
    useStudio.setState({ doc, selection, undo: [], redo: [] })
    useStudio.getState().snapshot()
    for (let i = 0; i < 3; i++) actions.runEditAction('turnLeft', false, true)
    actions.finishLiveEdit()
    expect(useStudio.getState().undo).toHaveLength(1)
    useStudio.getState().snapshot()
    for (let i = 0; i < 3; i++) actions.runEditAction('turnRight', false, true)
    actions.finishLiveEdit()
    const result = useStudio.getState().doc
    expect(sameContour(contour(R.primitives.must('spiral').geom(result.shapes[0].p).curves), contour(R.primitives.must('spiral').geom(doc.shapes[0].p).curves), 1e-7)).toBe(true)
  })
})

describe('nested reflection geometry and painting', () => {
  const map = (t: ReturnType<typeof compose>, p: V2) => ({ x: t.x + t.a * p.x - (t.w ?? 1) * t.b * p.y, y: t.y + t.b * p.x + (t.w ?? 1) * t.a * p.y })
  it('keeps legacy references unchanged and carries reflected winding through two nesting levels', () => {
    const p = { did: 1, cx: .2, cy: .1, r: .4, rot: .3 }, prim = R.primitives.must('sub')
    expect(prim.nested!(p)).not.toHaveProperty('w')
    expect(prim.transform(p, xfRotate(0))).not.toHaveProperty('w')
    const xf = xfReflect(.8), mirrored = prim.transform(p, xf)
    expect(mirrored.w).toBe(-1)
    const restored = prim.transform(mirrored, xf)
    expect(restored).not.toHaveProperty('w')
    expect(prim.same(p, restored, 1e-8)).toBe(true)
    const d = addShape(emptyDoc(), 'sub', mirrored).doc
    const plan = buildNestedDrawing(d.shapes, () => emptyDoc())
    expect(plan.roots[0].w).toBe(-1)
    const base = compose(IDENTITY, { id: 'a', ref: 'a', c: { x: p.cx, y: p.cy }, r: p.r, rot: p.rot })
    const reflected = compose(IDENTITY, plan.roots[0])
    const child = { id: 'b', ref: 'b', c: { x: .1, y: -.2 }, r: .3, rot: .4, w: -1 }
    for (const point of [{ x: .2, y: .4 }, { x: -.3, y: .1 }]) {
      const expected = xf.point(map(compose(base, child), point)), actual = map(compose(reflected, child), point)
      expect(actual.x).toBeCloseTo(expected.x, 10); expect(actual.y).toBeCloseTo(expected.y, 10)
    }
  })
  it('matches reflected child geometry and detects a reflected pair as a mirror arrangement', () => {
    const child = symmetryGeometry(addShape(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: .5, rot: .2, q: 6, w: 1 }).doc.shapes)
    const info = { geometry: child, sym: child.order, total: 0, load: 0, output: {} as never }
    const p = { did: 1, cx: -.3, cy: 0, r: .2, rot: .3 }, prim = R.primitives.must('sub')
    const mirrored = prim.transform(p, xfReflect(Math.PI / 2))
    const d = addShape(addShape(emptyDoc(), 'sub', p).doc, 'sub', mirrored).doc
    expect(symmetryGeometry(d.shapes, { sub: () => info }).axis).toBeCloseTo(Math.PI / 2, 6)
    expect(sameSubGeometry({ ...p, cx: 0 }, { ...p, cx: 0, w: -1 }, { sub: () => info }, 1e-6)).toBe(false)
    expect(sameSubGeometry(p, { ...p, w: 1 }, { sub: () => info }, 1e-6)).toBe(true)
    const centered = { ...p, cx: 0 }
    const centeredPair = addShape(addShape(emptyDoc(), 'sub', centered).doc, 'sub', prim.transform(centered, xfReflect(Math.PI / 2))).doc
    expect(symmetryGeometry(centeredPair.shapes, { sub: () => info }).axis).toBeCloseTo(Math.PI / 2, 6)
  })
})
