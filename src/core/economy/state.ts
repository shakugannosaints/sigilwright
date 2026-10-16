import Decimal from 'break_eternity.js'
import { R } from '../registry'
import type { GameState } from './types'
import { newSpeedrun, type SaveMode } from './speedrun'
import { newPrestigeLedger } from './prestige-ledger'
import { newDimensionProgress } from '../spatial/chapter'
import { emptyWorldLayout } from '../spatial/worldTypes'

export const SCHEMA = 18
export const ECONOMY_VERSION = 14

/** All prestige layers start a fresh run, including automation's per-run observations. */
export function newRun(now = Date.now()): GameState['run'] {
  return { manaTotal: new Decimal(0), insightTotal: new Decimal(0), start: now, time: 0 }
}

export function initialRuleStates(): GameState['rules'] {
  const out: GameState['rules'] = {}
  for (const r of R.rules.all()) out[r.id] = r.discovery === 'start' ? 'mastered' : 'unknown'
  return out
}

export function newState(now = Date.now(), mode: SaveMode = 'normal'): GameState {
  const res: Record<string, Decimal> = {}
  for (const r of R.resources.all()) res[r.id] = new Decimal(0)
  return {
    schema: SCHEMA,
    economyVersion: ECONOMY_VERSION,
    starHistory: [],
    starCosts: {},
    legacyAlbumSlots: 0,
    automationPhase: 0,
    created: now,
    lastSeen: now,
    ...(mode === 'speedrun' ? { speedrun: newSpeedrun() } : {}),
    res,
    prestige: newPrestigeLedger(),
    run: newRun(now),
    life: { manaTotal: new Decimal(0), playTime: 0, reforges: 0, stardustTotal: new Decimal(0), shapesPlaced: 0, designsSaved: 0, fastestReforge: 0, ascensions: 0, crownTotal: new Decimal(0), unities: 0, sealTotal: new Decimal(0), precisionBest: 1 },
    upgrades: {},
    research: [],
    dimensionProgress: newDimensionProgress(),
    spatialWorld: emptyWorldLayout(),
    researchHistory: [],
    researchDiscoveries: [],
    researchLv: {},
    techniques: [],
    rules: initialRuleStates(),
    designs: {},
    designOrder: [],
    designFolders: [],
    studioDrafts: {},
    blueprint: { nodes: [{ id: 'n1', type: 'condenser', x: 520, y: 220 }], links: [] },
    ley: { pos: {}, lines: [] },
    leyPresets: [], supplyPlans: {},
    album: [],
    stars: [],
    named: {},
    namedDiscoveries: {},
    leyDiscoveries: {},
    familiars: {},
    automation: { clockProtectAscend: true, scribeOnlyKnown: false, target: '', ascendTarget: '', unityTarget: '', ascendGain: '1', unityGain: '1', queue: [], supply: false, supplyCurrency: '', supplyMode: 'goal', supplyWeights: {} },
    // Stage counts accompany paid fractions when balance divides an existing course.
    flags: { 'fix.paintStars':1, 'fix.coatingEntry':1, 'fix.coating1':1, 'fix.worldChapter':1, 'fix.dimensionChapters':1, 'fix.dimensionGraduation':1, 'fix.dimensionMigration':1, 'fix.crownRebuild': 1, 'fix.investmentRebuild': 1, 'fix.courseStages': 1, 'fix.courseGranularity': 1,
      'fix.courseSteps.2': R.research.get('r.course.2.1')?.levels ?? 16,
      'fix.courseSteps.3': R.research.get('r.course.3.1')?.levels ?? 24,
      'fix.courseSteps.4': R.research.get('r.course.4.1')?.levels ?? 24,
      'fix.courseSteps.5': R.research.get('r.course.5.1')?.levels ?? 48,
      'fix.albumSteps': R.research.get('r.album.0.1')?.levels ?? 24 },
    seen: [],
    guide: { done: [] },
    ward: 1,
    trials: {},
    nextId: 2,
  }
}
