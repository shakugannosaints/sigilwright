import type { InscriptionContext, InscriptionResult, InscriptionSpec } from './inscription'
import type { V2 } from '../math/vec'
import type { InkBand, InkContext } from '../ink/types'

/** Numeric parameters of a shape, in ward units (ward radius = 1) and radians. */
export type Params = Record<string, number>

/** A persistent construction binding: this shape is derived from `source` through `construct`. */
export interface Binding {
  construct: string
  source: string
  args: Params
}

export interface ShapeDef {
  id: string
  /** Stable, human-facing index (#n) within the document. */
  seq: number
  prim: string
  p: Params
  /** Player label; presentation only, never a geometric parameter. */
  name?: string
  /** Guides participate in snapping only. */
  guide?: boolean
  /** Durable pigment layer; excluded from geometric quality and discoveries. */
  ink?: InkBand[]
  /** Graduation-side coloring; independent of historical pigment doses. */
  paint?: import('../paint/types').PaintBand[]
  bind?: Binding
}

export interface SigilDoc {
  /** Authored two-dimensional color areas. Independent of geometry and production. */
  areaPaint?: import('../paint/types').AreaPaint
  /** A painted reference interface; never a geometric primitive or a permission receipt. */
  paint?: import('../paint/types').BoundaryPaint
  /** Missing means the original planar format. Renderer state is never persisted here. */
  shapes: ShapeDef[]
  nextSeq: number
  /** Intended use for coreless designs; older documents default to amplification. */
  purpose?: 'amplifier' | 'processing'
  /** Ring inscription (铭环), written around the ward. */
  ins?: InscriptionSpec
}

export const emptyDoc = (): SigilDoc => ({ shapes: [], nextSeq: 1 })

export type Curve =
  | { t: 'circle'; c: V2; r: number }
  | { t: 'seg'; a: V2; b: V2 }
  | { t: 'ray'; o: V2; d: V2 }

export type Family = 'circle' | 'polygon' | 'star' | 'segment' | 'ray' | 'arc' | 'curve'

export interface ShapeGeom {
  family: Family
  curves: Curve[]
  /** Outer vertices (polygon / star), endpoints (segment), origin (ray). */
  vertices: V2[]
  /** Points tested for anchoring. */
  anchorPoints: V2[]
  center?: V2
  /** Circle radius, or circumradius for polygons and stars. */
  radius?: number
  sides?: number
  star?: { n: number; k: number; inner: V2[] }
  /** Scale used for the precision threshold. */
  size: number
  /** Farthest distance from the ward center reached by the bounded part of the shape. */
  extent: number
  /** Points used by snapping (centers, vertices, midpoints). */
  snaps: { p: V2; kind: 'center' | 'vertex' | 'mid' | 'intersection' }[]
  /** Circular arc (chapter IV): supporting circle, endpoints and unit travel directions at each end (p0 → p1). */
  arc?: ArcInfo
  /** Parametric curve (chapter IV): sampled path plus the exact features rules read. */
  curve?: CurveInfo
}
export interface ArcInfo {
  c: V2
  r: number
  p0: V2
  p1: V2
  /** Travel direction leaving p0 and arriving at p1. */
  t0: V2
  t1: V2
  /** Sampled points from p0 to p1. */
  path: V2[]
}
export interface CurveInfo {
  kind: 'rose' | 'cycloid' | 'spiral'
  c: V2
  R: number
  rot: number
  /** Petals (rose) or cusps (cycloid); quarter turns (spiral). */
  n: number
  path: V2[]
  /** Rose: angular half-width of each petal and the rose frequency k (r = R cos kθ). */
  petal?: { half: number; k: number }
  /** Cycloid: cusp points. */
  cusps?: V2[]
}

/** Similarity transform applied to shape parameters (rotation / reflection / translation / scale). */
export interface Xf {
  point(p: V2): V2
  angle(a: number): number
  scale: number
}

export type BaseElementId = 'fire' | 'earth' | 'water' | 'wind'
export type FusedElementId = 'steam' | 'magma' | 'thunder' | 'dust'
export type ExtendedFusedElementId = 'fireWind' | 'earthWater'
export type TernaryElementId = 'fireEarthWater' | 'fireEarthWind' | 'fireWaterWind' | 'earthWaterWind'
export type SecondaryElementId = FusedElementId | ExtendedFusedElementId
/** Aether: the fifth element of chapter III (pentagon cores). Stored, spent on aether upgrades. */
export type AetherId = 'aether'
export type ElementId = BaseElementId | SecondaryElementId | TernaryElementId | AetherId
/** The four elements produced by cores. */
export const BASE_ELEMENTS: BaseElementId[] = ['fire', 'earth', 'water', 'wind']
/** Fused elements, produced by confluence and the fusion node. */
export const FUSED_ELEMENTS: FusedElementId[] = ['steam', 'magma', 'thunder', 'dust']
export const EXTENDED_FUSED_ELEMENTS: ExtendedFusedElementId[] = ['fireWind', 'earthWater']
export const TERNARY_ELEMENTS: TernaryElementId[] = ['fireEarthWater', 'fireEarthWind', 'fireWaterWind', 'earthWaterWind']
export const SECONDARY_ELEMENTS: SecondaryElementId[] = [...FUSED_ELEMENTS, ...EXTENDED_FUSED_ELEMENTS]
export const ELEMENTS: ElementId[] = [...BASE_ELEMENTS, ...SECONDARY_ELEMENTS, 'aether', ...TERNARY_ELEMENTS]
/** Fusion recipes: fused element ← two base elements. */
export const FUSIONS: Record<FusedElementId, [BaseElementId, BaseElementId]> = {
  steam: ['fire', 'water'], magma: ['fire', 'earth'], thunder: ['wind', 'water'], dust: ['earth', 'wind'],
}
export function fusionOf(a: ElementId, b: ElementId): FusedElementId | undefined {
  for (const [f, [x, y]] of Object.entries(FUSIONS) as [FusedElementId, [BaseElementId, BaseElementId]][])
    if ((a === x && b === y) || (a === y && b === x)) return f
  return undefined
}

/** 'aware' records recognized geometry whose effects are not yet active. */
export type RuleState = 'unknown' | 'aware' | 'mastered'
export type RulePhase = 'core' | 'structure' | 'global' | 'load' | 'derive' | 'inscription'

export interface CircleF {
  id: string
  c: V2
  r: number
}

export interface FeatureShape {
  id: string
  seq: number
  prim: string
  family: Family
  geom: ShapeGeom
  load: number
  /** This active shape's contribution after local load reductions, before total rounding. */
  settledLoad?: number
  weight: number
  /** Active for its endpoints or core licence, but adds no independent ink. */
  retraced?: boolean
  active: boolean
  /** Why the shape is excluded from analysis, when inactive. */
  reason?: 'precision' | 'outside' | 'guide' | 'merged'
}

export interface Junction {
  p: V2
  ids: string[]
  /** Independent complete outlines at this point; source IDs remain provenance. */
  geometryIds?: string[]
}

export interface Core {
  id: string
  kind: 'polygon' | 'spokes' | 'derived' | 'sub'
  rule: string
  element: ElementId
  base: number
  /** Primitive that directly owns this core, when one exists. */
  sourceShapeId?: string
  /** Shared complete-boundary identity, independent of the editing tool. */
  geometryId?: string
  /** Contributing ink for provenance/highlights; not geometric membership. */
  shapeIds: string[]
  center: V2
  vertices: V2[]
  edges: [V2, V2][]
  circumR: number
  sides: number
  /** Embedded design number and its uncapped geometric order, inherited from SubInfo.sym. */
  sub?: { did: number; sym: number }
}

export interface Features {
  /** Original paid layers, including aliases folded into one physical stroke. */
  paint?: Map<string, ShapeDef>
  ward: CircleF
  shapes: FeatureShape[]
  active: FeatureShape[]
  /** Endpoint evidence when folding a complete tracing changes the segment set. */
  unfoldedSpokes?: { hub: V2; ids: string[]; tips: V2[] }[]
  circles: CircleF[]
  points: Junction[]
  /** Indices into points with at least three independently supplied contacts. */
  junctionIndices: number[]
  cores: Core[]
  /** Cores contributed by embedded sub-sigils (kept apart so vertex-based rules skip them). */
  subCores: Core[]
  byId: Map<string, FeatureShape>
  /** Source shape definitions of active shapes (params for symmetry tests). */
  src: Map<string, ShapeDef>
  /** Valid coincident source objects retained as alternative licences/provenance. */
  aliases?: Map<string, string[]>
  /** Geometric tolerance (ward units) used by every relation test on these features. */
  tol: number
  /** Rules that produced at least one active hit so far in this pass (filled by the analyzer). */
  applied: Set<string>
  /** Analysis context of this pass (ward tier, precision, rule states). */
  ctx?: AnalyzeContext
  /** Recursive active geometry, independent of rule mastery and reward caps. */
  geometry?: SymmetryGeometry
  /** Temporary fingerprints within one pure named-detection pass; removed before returning. */
  detectionKeys?: Map<object, string>
}

export interface SymmetryShape {
  prim: string
  p: Params
  /** A complete assembled outline; editing parameters remain in the source doc. */
  outline?: ShapeGeom
  child?: SymmetryGeometry
}

export interface SymmetryGeometry {
  shapes: SymmetryShape[]
  /** Infinity denotes continuous rotation symmetry, not an arbitrarily high finite order. */
  order: number
  axis?: number
  /** Compatibility for a resolver that supplies only an order, without child geometry. */
  opaque?: number
}

/** What a parent sigil sees of an embedded design. */
export interface SubInfo {
  output: Record<ElementId, number>
  total: number
  load: number
  /** Child's uncapped geometric order; used by st.nest, independent of rule mastery. */
  sym: number
  geometry?: SymmetryGeometry
  /** Unscaled, undiscounted complexity for geometric quality and fixed certification. */
  expandedLoad?: number
}

export interface AnalyzeContext {
  /** Economic-only coloring context. It is not part of geometric quality or trial rights. */
  paint?: import('../paint/types').PaintContext
  /** Ephemeral economic callbacks; never serialized, used by geometric proofs or scoring. */
  paintRuntime?: import('../paint/planar').PlanarPaintSession & { inherited?: Partial<Record<ElementId, number>> }
  paintFusionGain?(sources: string[], domains: string[], element: ElementId): number
  paintDocument?(did:number):SigilDoc|undefined
  paintDepth?:number
  /** Economic inputs stay out of the geometry context/cache identity. */
  elementIncome?: Partial<Record<ElementId,string>>
  ink?: InkContext
  capacity: number
  /** Minimum shape size (fraction of ward radius). */
  precision: number
  symCap: number
  junctionCap: number
  /** Ward tier (chapter). Rules above the tier stay dormant. Defaults to 1. */
  wardTier?: number
  ruleState(id: string): RuleState
  /** Whether the first formal purchase is still available for a drawing reward. */
  researchPending?(id: string): boolean
  /** Resolves an embedded design (sub-sigil) at the next depth; null when unavailable. */
  sub?(did: number): SubInfo | null
  /** Content identity for equivalent saved references. */
  subIdentity?(did: number): string
  /** Recursive rotation period for reference deduplication, distinct from SubInfo.sym. */
  subSymmetry?(did: number): number
  /** Multiplicative tuning per rule id (e.g. upgrades that strengthen a rule). */
  tune(key: string, fallback: number): number
  /** Ring inscription limits; absent while the inscription is locked. */
  ins?: InscriptionContext
  /** Economic passes inherit settled child load by area; certification keeps its fixed legacy load. */
  localSubLoad?: boolean
  /** Settled production load, including children without transferable output. */
  subLoad?(did: number): number
}

export interface RuleHit {
  /** Economic provenance for shared source allocation and color diagnosis. */
  sourceIds?: string[]
  domainIds?: string[]
  /** Post-graduation direct recipes include primary income once, in Decimal
   * settlement. Geometric scores and historical binary recipes stay nominal. */
  incomeSources?: ElementId[]
  core?: string
  /** A new core created by a core-phase rule. */
  newCore?: Core
  mul?: number
  /** Multiplier applied to amplifier arrays instead of `mul` (defaults to `mul`). */
  ampMul?: number
  /** Additive structural weight as a share of final drawing capacity. */
  ampWeightShare?: number
  /** Additive throughput in base-T units per capacity, settled with eta. */
  ampThroughputShare?: number
  /** Throughput multiplier for amplifier arrays. */
  tMul?: number
  /** Elements produced directly (derive phase), per second before resonance. */
  produce?: Partial<Record<ElementId, number>>
  /** Inscription phase: glyphs (by index) that weigh `w` instead of 1. */
  insWeight?: { idx: number[]; w: number }
  /** Per-shape load multiplier (load phase). */
  loadMul?: { shape: string; mul: number }
  /** Display value (count, multiplier, etc.). */
  value?: number
  count?: number
  highlight: string[]
  points?: V2[]
}

export interface AnalysisLine {
  /** Resolved evidence retained for comparisons; never re-evaluate rules on hover. */
  hits?: { highlight: string[]; mul?: number; ampWeightShare?: number; ampThroughputShare?: number }[]
  rule: string
  phase: RulePhase
  state: RuleState
  active: boolean
  mul?: number
  /** Actual amplifier channels, kept separate from generator production. */
  ampMul?: number
  ampWeightShare?: number
  ampThroughputShare?: number
  tMul?: number
  count?: number
  value?: number
  highlight: string[]
  points: V2[]
}

export interface CoreResult {
  core: Core
  value: number
  muls: { rule: string; mul: number }[]
}

export interface SigilAnalysis {
  /** Resolved geometry factors, shared with the preview worker and the editor breakdown. */
  factors?: { global: number; amp: number; ampK: number; ampBaseT: number; throughput: number; structureWeight?: number; structureThroughput?: number }
  /** Editor-only fixed curve benchmark; populated by preview, including its worker. */
  curveQuality?: { contribution: number; share: number; total: number; eligible: boolean }
  kind: 'generator' | 'amplifier' | 'processing'
  /** Both amplifier and processing structural predicates hold; research gates the UI separately. */
  purposeSwitchable?: boolean
  output: Record<ElementId, number>
  total: number
  m: number
  /** Four-element geometry before inscription and economy. */
  geometricFour: number
  T: number
  load: number
  expandedLoad: number
  capacity: number
  eta: number
  /** Actual active geometry; global reward caps and rule mastery do not change it. */
  symmetry: { n: number; mirror: boolean; axis?: number }
  leads: number
  junctions: number
  weight: number
  cores: CoreResult[]
  lines: AnalysisLine[]
  /** Explore rules satisfied by the design while still undiscovered (discovered on notice). */
  unknown: string[]
  /** Rules satisfied while aware but not yet mastered. */
  pending: string[]
  /** Geometry satisfying an unmastered research unlock, without effects or discovery grants. */
  observations?: { rule: string; highlight: string[] }[]
  named: { id: string; highlight: string[] }[]
  /** Ring inscription result (present when the design carries an inscription and it is unlocked). */
  ins?: InscriptionResult
  shapesActive: number
  shapesTotal: number
  features: Features
}
