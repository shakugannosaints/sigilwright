import type { V2 } from '../math/vec'
import type { Modifier } from '../stats/stats'
import type { AnalyzeContext, Family, Features, Params, RuleHit, RulePhase, ShapeDef, ShapeGeom, Xf } from './types'

export interface Handle {
  id: string
  p: V2
  kind: 'move' | 'size' | 'rotate' | 'point'
}

export interface ParamSpec {
  key: string
  kind: 'x' | 'y' | 'len' | 'angle' | 'int'
  min?: number
  max?: number
  /** Allowed integer values (e.g. star {n/k} pairs are validated by `normalize`). */
  options?: number[]
}

export interface PrimitiveDef {
  id: string
  family: Family
  nameKey: string
  icon: string
  hotkey?: string
  /** 'center': press = center, drag = size. 'twoPoint': press = start, drag = end. */
  gesture: 'center' | 'twoPoint'
  /** Research ID that unlocks the primitive; null = available from the start. */
  unlock: string | null
  /** Command-bar verb, e.g. `tri`. */
  verb: string
  params: ParamSpec[]
  create(a: V2, b: V2 | null, opts: { defaultSize: number; rot?: number; variant?: Params }): Params
  normalize?(p: Params): Params
  geom(p: Params): ShapeGeom
  load(p: Params): number
  /** Structure weight used by amplifier arrays. */
  weight(p: Params): number
  transform(p: Params, xf: Xf): Params
  same(a: Params, b: Params, tol: number): boolean
  handles(p: Params): Handle[]
  drag(p: Params, handle: string, to: V2, from: { p: Params; at: V2 }): Params
  /** Semitone offset used by geometry sonification. */
  tone: number
}

export interface ConstructDef {
  id: string
  nameKey: string
  icon: string
  unlock: string | null
  /** Rotate / mirror copies behave as one symmetry group. */
  group: boolean
  accepts(src: ShapeDef, family: Family): boolean
  /** Bindings to create when the construct is applied (one per derived shape). */
  spawn(src: ShapeDef, opts: Params): { prim: string; args: Params }[]
  derive(src: ShapeDef, args: Params, derivedPrim: string): { prim: string; p: Params }
  /** Map an edit of the derived shape back onto its source (and/or args). */
  inverse?(src: ShapeDef, args: Params, derivedPrim: string, next: Params): { source?: Params; args?: Params } | null
}

export type Discovery = 'start' | 'free' | 'research' | 'hidden'

export interface RuleDef {
  id: string
  phase: RulePhase
  order: number
  nameKey: string
  descKey: string
  flavorKey?: string
  icon: string
  discovery: Discovery
  /** Research that masters this rule (for 'research' and 'hidden'). */
  research?: string
  evaluate(f: Features, ctx: AnalyzeContext): RuleHit[]
}

export interface NamedSigilDef {
  id: string
  nameKey: string
  descKey: string
  flavorKey: string
  difficulty: number
  /** Returns highlighted shape ids when the figure is present. */
  detect(f: Features): string[] | null
  bonus: Modifier[]
  bonusKey: string
}
