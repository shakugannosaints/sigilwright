import type { InscriptionInput } from './inscription'
import type { V2 } from '../math/vec'
import type { Modifier } from '../stats/stats'
import type { AnalyzeContext, Family, Features, Params, RuleHit, RulePhase, ShapeDef, ShapeGeom, SigilDoc, Xf } from './types'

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
  /**
   * Drawing shortcut: when set and it returns parts, placing this shape places those parts instead
   * (e.g. the compound star {6/2} is two triangles). The document only ever holds the parts.
   */
  expand?(p: Params): { prim: string; p: Params }[] | null
  geom(p: Params): ShapeGeom
  load(p: Params): number
  /** Load that depends on the analysis context (sub-sigils); overrides `load` during analysis. */
  loadIn?(p: Params, ctx: AnalyzeContext): number
  /** Embedded design drawn inside the shape (sub-sigils): design number and placement. */
  nested?(p: Params): { did: number; c: V2; r: number; rot: number; w?: number }
  /** The outline encloses a construction program, whose complete geometry is not yet proved for symmetry. */
  symbolicGeometry?: boolean
  /** Structure weight used by amplifier arrays. */
  weight(p: Params): number
  transform(p: Params, xf: Xf): Params
  same(a: Params, b: Params, tol: number): boolean
  handles(p: Params): Handle[]
  drag(p: Params, handle: string, to: V2, from: { p: Params; at: V2 }): Params
  /** Semitone offset used by geometry sonification. */
  tone: number
}

/** An enclosing outline cannot substitute for the geometry or identity of its contents. */
export const hasInternalGeometry = (def: Pick<PrimitiveDef, 'nested' | 'symbolicGeometry'> | undefined): boolean =>
  !!(def?.nested || def?.symbolicGeometry)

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
  derive(src: ShapeDef, args: Params, derivedPrim: string, doc?: SigilDoc): { prim: string; p: Params }
  /** Map an edit of the derived shape back onto its source (and/or args). */
  inverse?(src: ShapeDef, args: Params, derivedPrim: string, next: Params): { source?: Params; args?: Params } | null
}

/**
 * How the player comes to know a rule:
 * - start:    known from the first session
 * - research: learned together with a research entry (e.g. the core rule of a new primitive)
 * - explore:  discovered the first time the geometry appears in the studio; active at once
 */
export type Discovery = 'start' | 'research' | 'explore'

export interface RuleDef {
  id: string
  phase: RulePhase
  order: number
  nameKey: string
  descKey: string
  flavorKey?: string
  icon: string
  discovery: Discovery
  /** Research that masters this rule (discovery 'research'). */
  research?: string
  /** Riddle shown for an undiscovered explore rule (tooltip in the codex). */
  hintKey?: string
  /** Minimum ward tier for the rule to take part in analysis (default 1). */
  tier?: number
  /**
   * Derive phase only: runs after every core has its final value, and may produce elements
   * directly (`RuleHit.produce`). `values` maps core id → final per-second output (η and global muls included).
   */
  derive?(f: Features, ctx: AnalyzeContext, values: Map<string, number>): RuleHit[]
  /** Inscription phase only: evaluates the written glyphs (see core/sigil/inscription). */
  inscribe?(input: InscriptionInput, ctx: AnalyzeContext): RuleHit[]
  /** Current coefficients for the rule description (e.g. `{ v: 1.6 }` fills "{v}" in descKey). */
  params?(ctx: AnalyzeContext): Record<string, number>
  /** Geometric evidence for exploration, independently of production eligibility. */
  recognize?(f: Features, ctx: AnalyzeContext): RuleHit[]
  evaluate(f: Features, ctx: AnalyzeContext): RuleHit[]
}

/**
 * Reward of a minor named figure ("curio"): constant-size time savings only.
 * - floor: an available upgrade gains `now` levels at once; its earned `lv` floor
 *   applies when the upgrade opens and after later resets.
 * - burst: `min` minutes of the resource's current production, granted at once.
 * - cut: a fraction of what the prestige layer would pay if performed now.
 */
export interface CurioReward {
  floor?: { up: string; lv: number; now?: number }
  burst?: { res: string; min: number }
  cut?: { layer: 'reforge' | 'ascend' | 'unity'; frac: number }
  startMana?: number
}
/** A transient discovery receipt. Skipped instant rewards are never queued. */
export interface CurioGrantResult {
  floor?: { up: string; lv: number; levels: number; skipped?: 'locked' | 'maxed' }
  burst?: { res: string; amount: string; skipped?: 'locked' | 'zero' }
  cut?: { layer: 'reforge' | 'ascend' | 'unity'; amount: string; skipped?: 'locked' | 'zero' }
  startMana?: number
}
export interface CurioInfo {
  /** Catalogue grouping only; discovery requires the declared drawing tools. */
  tier: number
  reward: CurioReward
}
/** Required native drawing tools, independent of the strokes used to construct a figure. */
export interface NamedProgress {
  primitives: readonly string[]
}
export interface NamedSigilDef {
  id: string
  /** Geometry can match earlier; recording requires these native drawing tools. */
  progress: NamedProgress
  /** Secret discoveries have no card, count or near-miss hint before completion. */
  hidden?: boolean
  /** Minor named figure: constant-size reward, listed apart, no near-miss hint. */
  minor?: CurioInfo
  /** Example construction (atlas thumbnail and tests). */
  sample?: () => SigilDoc
  nameKey: string
  descKey: string
  flavorKey: string
  difficulty: number
  /** Returns highlighted shape ids when the figure is present. */
  detect(f: Features): string[] | null
  bonus: Modifier[]
  bonusKey: string
}

/**
 * A drafting technique: a construction the player first performs by hand. Once the
 * geometry is detected in the studio, the technique grants its one-click tools.
 */
export interface TechniqueDef {
  id: string
  nameKey: string
  descKey: string
  /** Tooltip riddle shown while the technique is still to be learned. */
  hintKey: string
  icon: string
  order: number
  /** Techniques learned first. */
  requires?: string[]
  grants: { constructs?: string[]; tools?: string[] }
  /** Highlighted shape ids when the hand-made construction is present. */
  detect(f: Features): string[] | null
}
