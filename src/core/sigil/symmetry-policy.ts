import { R } from '../registry'
import { angleNear, TAU } from '../math/vec'
import { geometryRotationOrder, symmetryGeometry } from './symmetry-geometry'
import { rotationalOrder } from './symmetry'
import type { Features, ShapeDef } from './types'

type GlobalFeatures = Pick<Features, 'src' | 'ctx' | 'geometry'>
type FrameFeatures = Pick<Features, 'src' | 'geometry'>

/** Geometry includes children; progression caps only the global reward. */
export function globalRotationOrder(f: GlobalFeatures): number {
  return (f.geometry ?? symmetryGeometry([...f.src.values()], f.ctx)).order
}

export function globalMirrorAxis(f: GlobalFeatures): number | undefined {
  return (f.geometry ?? symmetryGeometry([...f.src.values()], f.ctx)).axis
}

/**
 * The independent frame contains only this layer's ordinary active definitions.
 * No reference can manufacture the symmetry required to reward itself.
 */
export function nestFrameRotationOrder(f: FrameFeatures): number {
  const frame = f.geometry?.shapes.filter(s => s.prim !== 'sub')
  return frame ? geometryRotationOrder({ shapes: frame, order: 1 })
    : symmetryGeometry([...f.src.values()].filter(s => s.prim !== 'sub' && !s.guide)).order
}

/**
 * Identity uses resolved, non-guide definitions supplied by its caller, regardless
 * of activity, rule mastery or reward cap. Its fixed search bound remains 24.
 * Equivalent child contents compare with their own recursive rotation period.
 */
export function identityRotationOrder(
  shapes: ShapeDef[], identity: (did: number) => string, childOrder: (did: number) => number,
): number {
  return rotationalOrder(shapes, 24, (prim, a, b, tol) => {
    const def = R.primitives.must(prim)
    if (prim !== 'sub') return def.same(a, b, tol)
    return identity(a.did) === identity(b.did)
      && def.same({ ...a, did: 0, rot: 0 }, { ...b, did: 0, rot: 0 }, tol)
      && angleNear(a.rot ?? 0, b.rot ?? 0, TAU / childOrder(a.did), tol)
  })
}
