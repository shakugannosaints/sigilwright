import type Decimal from 'break_eternity.js'
import type { Blueprint, BPNode, Flow, NodeSolveResult, PortDef } from '../graph/types'
import type { SigilAnalysis, SigilDoc, RuleState, ElementId } from '../sigil/types'
import type { Modifier, StatDef, StatSheet } from '../stats/stats'

export interface DesignRevision {
  rev: number
  doc: SigilDoc
  at: number
}

export interface Design {
  id: string
  name: string
  doc: SigilDoc
  rev: number
  history: DesignRevision[]
  created: number
  updated: number
}

export interface GameState {
  schema: number
  created: number
  lastSeen: number
  res: Record<string, Decimal>
  run: { manaTotal: Decimal; insightTotal: Decimal; start: number; time: number }
  life: {
    manaTotal: Decimal
    playTime: number
    reforges: number
    stardustTotal: Decimal
    shapesPlaced: number
    designsSaved: number
    fastestReforge: number
  }
  upgrades: Record<string, number>
  research: string[]
  rules: Record<string, RuleState>
  designs: Record<string, Design>
  designOrder: string[]
  blueprint: Blueprint
  stars: string[]
  named: Record<string, number>
  familiars: Record<string, boolean>
  /** Onboarding and feature flags. */
  flags: Record<string, number>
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
  resetOn: 'reforge' | 'never'
}

export interface UpgradeDef {
  id: string
  nameKey: string
  descKey: string
  icon: string
  group: 'workshop' | 'element'
  currency: string
  baseCost: number
  growth: number
  max?: number
  order: number
  visible(s: GameState): boolean
  mods(level: number): Modifier[]
  /** Short effect description values for the current and next level. */
  show(level: number): { cur: string; next: string }
}

export interface ResearchDef {
  id: string
  nameKey: string
  descKey: string
  flavorKey?: string
  icon: string
  cost: Record<string, number>
  requires: string[]
  /** Hidden until the player becomes aware of this rule. */
  gateRule?: string
  unlocks: { prims?: string[]; constructs?: string[]; rules?: string[]; nodes?: string[]; tools?: string[] }
  mods?: Modifier[]
  col: number
  row: number
}

export interface StarDef {
  id: string
  nameKey: string
  descKey: string
  cost: number
  requires: string[]
  x: number
  y: number
  mods?: Modifier[]
  /** Feature flags granted while the star is lit (e.g. familiars). */
  grants?: string[]
}

export interface FamiliarDef {
  id: string
  nameKey: string
  descKey: string
  upgrade: string
  grant: string
}

export interface NodeEnv {
  stats: StatSheet
  analysis?: SigilAnalysis
  /** Resonance exponent k. */
  k: number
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
  canReset(s: GameState, stats: StatSheet): boolean
  gain(s: GameState, stats: StatSheet): Decimal
  apply(s: GameState, stats: StatSheet): void
}

export type { StatDef }
