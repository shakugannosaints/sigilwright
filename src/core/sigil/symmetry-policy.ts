import { geometryRotationOrder, symmetryGeometry } from './symmetry-geometry'
import { R } from '../registry'
import { hasInternalGeometry } from './defs'
import type { Features, ShapeDef, SubInfo } from './types'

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
  const frame = f.geometry?.shapes.filter(s => !hasInternalGeometry(R.primitives.get(s.prim)))
  return frame ? geometryRotationOrder({ shapes: frame, order: 1 })
    : symmetryGeometry([...f.src.values()].filter(s => !hasInternalGeometry(R.primitives.get(s.prim)) && !s.guide)).order
}

/**
 * Identity uses resolved, non-guide definitions supplied by its caller, regardless
 * of activity, rule mastery or reward cap. It shares the uncapped geometry engine.
 * Equivalent child contents compare with their own recursive rotation period.
 */
export function identityRotationOrder(
  shapes: ShapeDef[], identity: (did: number) => string, childOrder: (did: number) => number,
): number {
  const tokens = new Map<string, number>()
  return symmetryGeometry(shapes, { sub: did => {
    const key = identity(did), token = tokens.get(key) ?? tokens.size
    tokens.set(key, token)
    const order = childOrder(did)
    return { output: {} as SubInfo['output'], total: 0, load: 0, sym: order,
      geometry: { shapes: [], order, opaque: token } }
  } }).order
}
