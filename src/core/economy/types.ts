import type { LeyState } from '../ley/ley'
import type { LeyPreset } from '../ley/presets'
import type Decimal from 'break_eternity.js'
import type { DecimalSource } from '../math/format'
import type { CostCurve } from './cost'
import type { ProgressGoal } from './goals'
import type { SupplyPlan } from './supply'
import type { SigilEconomy } from '../sigil/economy'
import type { Blueprint, BPNode, Flow, NodeSolveResult, PortDef } from '../graph/types'
import type { SigilAnalysis, SigilDoc, RuleState, ElementId } from '../sigil/types'
import type { Modifier, StatDef, StatSheet } from '../stats/stats'
import type { SpeedrunState } from './speedrun'
import type { InkWorld, InkContext, InkId } from '../ink/types'

export interface DesignRevision {
  rev: number
  doc: SigilDoc
  at: number
}

export interface Design {
  id: string
  folderId?: string
  name: string
  doc: SigilDoc
  rev: number
  /** Explicitly saved without solving; only a completed manual editor solve releases it. */
  unresolved?: boolean
  history: DesignRevision[]
  created: number
  updated: number
}

/** The current working canvas, separate from designs published to the library. */
export interface StudioDraft {
  solveEnabled?: boolean
  designId?: string
  name: string
  doc: SigilDoc
  trial?: string
  editor?: StudioEditorState
}
export interface SpatialEditorState {
  mode?:'draw'|'observe';tool?:string;solid?:import('../spatial/types').SolidKind;gizmo?:'translate'|'rotate'|'scale'
  view?:'free'|'front'|'back'|'left'|'right'|'top'|'bottom'|'plane';panel?:'tools'|'objects'|'properties'|'analysis'|'canvas'
  hidden?:string[];solo?:string;isolated?:string[];locked?:string[];clip?:number
  showGrid?:boolean;showBoundary?:boolean
  camera?:{position:number[];up:number[];target:number[];zoom:number}
}
export interface StudioEditorState {
  tool?:string;selection?:string[];snap?:boolean;guideMode?:boolean
  planarPaint?: import('../paint/drawing').PaintEditor
  planarView?:{zoom:number;px:number;py:number};spatial?:SpatialEditorState
}

/** One enshrined work. Missing `slot` identifies a preserved pre-0.1.0.3 snapshot. */
export interface AlbumEntry {
  id: string; did: string; name: string; doc: SigilDoc; P: number; sig: string[]; named: string[]; at: number
  slot?: number
  /** Contribution of the assigned method, certified when the snapshot was submitted. */
  methodShare?: number
  /** New works pass three reviews; missing means a preserved completed work. */
  stage?: number
}

export interface GameState {
  inkWorld?: InkWorld
  schema: number
  economyVersion: number
  /** Learned chart capabilities and old album openings survive resets and migrations. */
  starHistory: string[]
  /** Price actually paid for a chart entry; rebuilding never reprices old purchases. */
  starCosts: Record<string, Decimal>
  legacyAlbumSlots: number
  created: number
  lastSeen: number
  /** Durable cursor of an original offline interval; no player operations until it finishes. */
  offlineProgress?: { total:number; remaining:number; until:number; capped:boolean; started:boolean; before:Record<string,string> }
  /** Present only on saves created for a speedrun; survives every reset and import/export. */
  speedrun?: SpeedrunState
  res: Record<string, Decimal>
  /** Produced lower currencies in this upper cycle, including spent amounts.
   * Claimed fields are advances against the current settlement, never wallets. */
  prestige: { dustCycle: Decimal; crownCycle: Decimal; dustClaimed: Decimal; crownClaimed: Decimal; sealClaimed: Decimal }
  /** Peak logs use ordinary numbers or Decimal text; `peak` is pre-R9. `clockPeakLg` only tracks the working clock. */
  run: { manaTotal: Decimal; insightTotal: Decimal; start: number; time: number; peak?: number; peakLg?: number | string; clockPeakLg?: number | string }
  life: {
    manaTotal: Decimal
    playTime: number
    reforges: number
    stardustTotal: Decimal
    shapesPlaced: number
    designsSaved: number
    fastestReforge: number
    ascensions: number
    /** Lifetime crowns; unlike prestige.crownCycle this survives unity. */
    crownTotal: Decimal
    /** Unity resets performed (chapter IV). */
    unities: number
    /** Lowest precision floor ever reached (the rewrite «恒精» holds the floor at this record). */
    precisionBest: number
    /** Seals earned across all unities. */
    sealTotal: Decimal
  }
  upgrades: Record<string, number>
  research: string[]
  /** Independent second campaign; ordinary ward/reset multipliers never read this progress. */
  dimensionProgress: import('../spatial/chapter').DimensionProgress
  spatialWorld: import('../spatial/worldTypes').SpatialWorldLayout
  worldPlans?: import('../save/worldPackage').WorldPlan[]
  worldEnding?: import('../spatial/worldTypes').WorldEndingSnapshot
  /** Entries researched at least once, retained through every reset. */
  researchHistory: string[]
  /** One-off research unlocks discovered through geometric evidence, retained through resets. */
  researchDiscoveries: string[]
  /** Levels of multi-level research (deepening); one-shot research lives in `research` only. */
  researchLv: Record<string, number>
  /** Learned drafting techniques (hand-made constructions that grant tools). */
  techniques: string[]
  rules: Record<string, RuleState>
  designs: Record<string, Design>
  designOrder: string[]
  /** Flat library folders; design IDs remain global and survive moves. */
  designFolders: { id: string; name: string }[]
  /** Restored when resuming the studio; retained through prestige resets. */
  studioDraft?: StudioDraft
  /** One retained canvas per dimension; studioDraft remains the active canvas. */
  studioDrafts?: Partial<Record<'2'|'3', StudioDraft>>
  blueprint: Blueprint
  supplyPlans: Record<string, SupplyPlan>
  /** Ley map (chapter V): node positions and ley lines; kept through every reset. */
  ley: LeyState
  /** Named ley-layout snapshots, retained through every reset. */
  leyPresets: LeyPreset[]
  /** Album (chapter VI): enshrined works, snapshots kept through every reset. */
  album: AlbumEntry[]
  stars: string[]
  /** Formally collected figures; only these grant permanent bonuses and curio rights. */
  named: Record<string, number>
  /** Geometric discoveries awaiting manual collection; collected entries remain discovered. */
  namedDiscoveries: Record<string, number>
  leyDiscoveries: Record<string, number>
  /** Saved on/off preferences, retained even while the granting stars are unlit. Missing means on. */
  familiars: Record<string, boolean>
  /** Automation preferences belong to the save and survive every prestige reset. */
  automation: { clockProtectAscend: boolean; scribeOnlyKnown: boolean; target: string; ascendTarget: string; unityTarget: string; ascendGain: DecimalSource; unityGain: DecimalSource; queue: ProgressGoal[]; supply: boolean; supplyCurrency: string; supplyMode: 'goal' | 'weights'; supplyWeights: Record<string, number> }
  /** Phase of the shared half-second automation clock, including offline progress. */
  automationPhase: number
  /** Onboarding and feature flags. */
  flags: Record<string, number>
  /** Codex entries the player has already looked at (drives the "new" markers). */
  seen: string[]
  /** Guide progress: completed step IDs; `snap` keeps values the stage cards compare against. */
  guide: { done: string[]; snap?: Record<string, number> }
  /** Research the player pinned as their current target. */
  pin?: string
  /** Ward tier (chapter), kept through every reset. */
  ward: number
  /** Trial records: best score per trial (only the highest counts). */
  trials: Record<string, number>
  nextId: number
  /** Unknown top-level data from newer versions is preserved here. */
  extra?: Record<string, unknown>
}

export interface ResourceDef {
  id: string
  nameKey: string
  glyph: string
  color: string
  kind: 'currency' | 'element' | 'prestige'
  /** Mana per unit in the condenser. */
  condense?: number
  element?: ElementId
  resetOn: 'reforge' | 'ascend' | 'unity' | 'never'
}

export interface UpgradeDef {
  /** Unity records paid levels; rebuilding those levels uses this slower price growth. */
  rebuildGrowth?: number
  id: string
  nameKey: string
  descKey: string
  icon: string
  /** workshop / element reset on reforge; forge (stardust) stays until ascension. */
  group: 'workshop' | 'element' | 'forge' | 'aether' | 'rewrite' | 'crown' | 'law'
  resetOn?: 'reforge' | 'ascend' | 'unity' | 'never'
  currency: string
  baseCost: DecimalSource
  costCurve?: CostCurve
  growth: number
  /** Optional super-exponential factor: cost × growth2^(L(L−1)/2). */
  growth2?: number
  /** Price growth steepens at fixed level bands, independent of earnings. */
  bands?: { every: number; factor: number }
  max?: number
  /** Highest level currently unlocked by progression; independent of the final max. */
  levelCap?(s: GameState): number
  lockedKey?: string
  order: number
  visible(s: GameState): boolean
  mods(level: number): Modifier[]
  /** Short effect description values for the current and next level. */
  show(level: number): { cur: string; next: string }
}

export interface ResearchDef {
  campaign?: 'dimension' | 'coating'
  chapter?: number
  requiresPractice?: import('../spatial/chapter').DimensionPractice
  /** Dormant content: hidden, unavailable to all grants, and without active effects. */
  disabled?: boolean
  /** Kept only to interpret paid historical effects; unavailable for new purchases. */
  retired?: boolean
  id: string
  nameKey: string
  descKey: string
  flavorKey?: string
  icon: string
  cost: Record<string, DecimalSource>
  costCurves?: Record<string, CostCurve>
  /** Fixed level-only bill, for courses whose payment currencies vary by grade.
   * Already includes each currency's curve; never depends on player income. */
  costAt?(level: number): Record<string, DecimalSource>
  requires: string[]
  /** Explicit minimum levels for multi-stage prerequisites. */
  requiresLevels?: Record<string, number>
  /** Codex section. */
  branch: 'form' | 'system' | 'drafting' | 'deepen' | 'boundary' | 'ink'
  /** Keep later research out of the tree until this milestone is reached. */
  visibleAfter?: string
  /** Hide until this research is owned; previously paid entries remain visible. */
  visibleAfterResearch?: string
  /** Shown once the player has discovered this rule. */
  gateRule?: string
  requiresFlag?: string
  /** Multi-level research: number of levels (default 1). */
  levels?: number
  /** Current chapter limit; already-paid levels are never revoked. */
  levelCap?(s: GameState): number
  /** Cost growth per level for multi-level research. */
  growth?: number
  /** Effects at a given level (multi-level research). */
  modsAt?(level: number): Modifier[]
  /** Effect values for the current and next level (multi-level research). */
  show?(level: number): { cur: string; next: string }
  unlocks: { prims?: string[]; constructs?: string[]; rules?: string[]; nodes?: string[]; tools?: string[] }
  mods?: Modifier[]
  /** Minimum ward tier for the entry to appear. */
  tier?: number
  col: number
  row: number
}

/** Ordinary constellations, the crown ring, and three permanent coloring branches. */
export const STAR_SKIES = ['I', 'II', 'III', 'IV', 'V', 'crown', 'paintDust', 'paintCrown', 'paintSeal'] as const
export type StarSky = typeof STAR_SKIES[number]
export const SKY_CURRENCY: Record<StarSky, 'stardust' | 'crown' | 'seal'> = {
  I: 'stardust', II: 'stardust', III: 'stardust', IV: 'stardust', V: 'stardust', crown: 'crown',
  paintDust: 'stardust', paintCrown: 'crown', paintSeal: 'seal',
}

export interface StarDef {
  tier?: number
  id: string
  nameKey: string
  descKey: string
  cost: DecimalSource
  /** Fixed restoration bill for an already learned chart; never a new-purchase discount. */
  rebuildCost?: DecimalSource
  requires: string[]
  /** Tool research required for a first purchase; paid restoration keeps its rights. */
  requiresResearch?: string[]
  x: number
  y: number
  mods?: Modifier[]
  /** Which chart the star belongs to: first constellation, second constellation, or the crown ring. */
  sky?: StarSky
  /** Feature flags granted while the star is lit (e.g. familiars). */
  grants?: string[]
  resetOn?: 'unity' | 'never'
}

export interface FamiliarDef {
  id: string
  nameKey: string
  descKey: string
  /** Upgrade bought while affordable. */
  upgrade?: string
  grant: string
  /** A temporary pause reason (i18n key); leaves the player's on/off preference unchanged. */
  pauseReason?(g: import('./game').Game): string | undefined
  /** Custom behaviour, run twice a second while the familiar works. */
  act?(g: import('./game').Game): void
  /** Earliest possible action under unchanged rates; omitted actors are polled every half second. */
  nextIn?(g: import('./game').Game): number
}

export interface StageProjectDef {
  id: string; chapter: number; title: string; description: string
  goals: ProgressGoal[]
}

/** Fixed drawing constraints. Only the best score counts; processing trials use a virtual production benchmark. */
export interface TrialDef {
  id: string
  nameKey: string
  descKey: string
  icon: string
  order: number
  /** Minimum ward tier. */
  tier: number
  requires?: string[]
  requiresFlag?: string
  /** Fixed capacity during the trial. */
  capacity?: number
  /** Allowed primitives (all unlocked ones when omitted). */
  prims?: string[]
  maxShapes?: number
  /** Exact number of primitive cores (derived cores are free). */
  cores?: number
  kind: 'generator' | 'amplifier' | 'processing'
  processing?: {
    recipes: InkId[]
    pigmentBudget: number
    /** Capacity before E, and supply of each ingredient, in ink/minute. */
    capacityPerMinute: number
    materialPerMinute: number
    ink: InkContext
  }
  /** Reference score for the reward curve. */
  ref: number
  reward: { stat: string; coef: number; cap?: number }
}

export interface WardRequirement {
  key: string
  params?: Record<string, string | number>
  /** Progress 0..1. */
  progress: number
  ok: boolean
}

/** A ward tier (chapter gate). */
export interface WardTierDef {
  id: string
  tier: number
  nameKey: string
  descKey: string
  requirements(g: import('./game').Game): WardRequirement[]
  /** Paid on advancing. */
  cost: Record<string, DecimalSource>
}

export interface NodeEnv {
  worldCore?: { enabled: boolean; eta: number }
  dimension?: import('../spatial/capabilities').SpatialCapabilities
  /** Unsolved cards expose staging ports but cannot participate in production. */
  unresolved?: boolean
  stats: StatSheet
  /** Stable unlocked merger channels; connected legacy channels remain addressable. */
  routingElements?: ElementId[]
  /** Exact settled geometry needed by delivery; recognition uses full analysis separately. */
  analysis?: Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour' | 'm' | 'T'> & { economy?: SigilEconomy }
  /** Resonance exponent k. */
  k: number
  /** Ley-map multiplier for generator output (chapter V). */
  ley?: number
  /**
   * Flow unit. Element channels of every Flow are expressed in multiples of `unit` (the global output
   * multiplier), so plain numbers stay small at any magnitude; the aether channel keeps raw units.
   * `inv` = 1/unit as a plain number (0 once it underflows). Economy flows are linear in the unit.
   */
  unit: Decimal
  /** Optional normalized aether channel. Legacy standalone node callers use raw aether. */
  aetherUnit?: Decimal
  inv: number
}

export interface NodeTypeDef {
  id: string
  nameKey: string
  descKey: string
  icon: string
  usesSlot: boolean
  /** Feature flag / research that makes the node available; null = always. */
  unlock: string | null
  ports(node: BPNode, env: NodeEnv): PortDef[]
  solve(node: BPNode, input: Record<string, Flow>, env: NodeEnv): NodeSolveResult
}

export interface PrestigeDef {
  id: string
  nameKey: string
  currency: string
  threshold?: DecimalSource
  thresholdForState?(s: GameState): DecimalSource
  canReset(s: GameState, stats: StatSheet): boolean
  /** Quality/ley crystallization factor applied upstream, before lower-ledger conversion. */
  gain(s: GameState, stats: StatSheet, factor?: number): Decimal
  amountForGain?(s: GameState, stats: StatSheet, gain: Decimal, factor?: number): Decimal
  apply(s: GameState, stats: StatSheet): void
}

/** An angle-snapping division set for the studio ("dial"). */
export interface SnapSetDef {
  id: string
  /** Number of equal divisions of the full turn. */
  divisions: number
  /** Reference angle in degrees (90 = 12 o'clock). */
  offset: number
  /** Short label of the step, e.g. "30°". */
  label: string
  /** null = always available; otherwise the research that grants it. */
  unlock: null | { research: string }
}

export type { StatDef }
