import { add, reflect, rotate, scale, sub, type V2 } from '../math/vec'
import type { Xf } from './types'

const O: V2 = { x: 0, y: 0 }

export const xfRotate = (a: number, about: V2 = O): Xf => ({ point: p => rotate(p, a, about), angle: x => x + a, scale: 1 })
/** Reflection across the line through `about` at angle `axis`. */
export const xfReflect = (axis: number, about: V2 = O): Xf => ({
  point: p => add(reflect(sub(p, about), axis), about),
  angle: x => 2 * axis - x,
  scale: 1,
})
export const xfTranslate = (d: V2): Xf => ({ point: p => add(p, d), angle: x => x, scale: 1 })
export const xfScale = (s: number, about: V2 = O): Xf => ({ point: p => add(about, scale(sub(p, about), s)), angle: x => x, scale: s })
