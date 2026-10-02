import { R } from '../registry'
import { angleNear, TAU } from '../math/vec'
import { mirrorAxis, rotationalOrder } from './symmetry'
import type { Features, ShapeDef } from './types'

type GlobalFeatures = Pick<Features, 'active' | 'src' | 'subCores'>
type FrameFeatures = Pick<Features, 'src' | 'tol'>

/** Global rewards omit references once embedded cores exist, even when only some resolve. */
function globalShapes(f: GlobalFeatures): ShapeDef[] {
  return f.active.filter(s => !f.subCores.length || s.prim !== 'sub').map(s => f.src.get(s.id)!).filter(Boolean)
}

/** Rule-facing order, searched within the current reward cap; not recursive body symmetry. */
export function globalRotationOrder(f: GlobalFeatures, cap: number): number {
  return rotationalOrder(globalShapes(f), cap)
}

export function globalMirrorAxis(f: GlobalFeatures): number | undefined {
  return mirrorAxis(globalShapes(f))
}

/**
 * Nesting excludes centred references only. Off-centre references retain primitive
 * equality (including full-turn orientation), independent of identity canonicalisation.
 */
export function nestFrameRotationOrder(f: FrameFeatures, cap: number): number {
  const frame = [...f.src.values()].filter(s => !(s.prim === 'sub' && Math.hypot(s.p.cx, s.p.cy) <= Math.max(f.tol, 1e-6)) && !s.guide)
  return rotationalOrder(frame, cap)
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
