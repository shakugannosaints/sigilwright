import Decimal from 'break_eternity.js'
import type { Blueprint } from '../graph/types'
import { ECONOMY_VERSION } from './state'

export type SaveMode = 'normal' | 'speedrun'
export type SpeedrunSource = 'player' | 'automation' | 'system'
export type SpeedrunActionType = 'start' | 'upgrade' | 'research' | 'star' | 'reforge' | 'ascend' | 'unity' | 'ward' |
  'design-create' | 'design-save' | 'design-delete' | 'node-add' | 'node-remove' | 'node-config' | 'connect' | 'disconnect' |
  'blueprint' | 'ley' | 'trial' | 'album' | 'album-remove' | 'discovery' | 'familiar' | 'automation' | 'pin' | 'ending' | 'import' | 'test-tool'
export interface SpeedrunAction { type: SpeedrunActionType; data: Record<string, unknown> }
export interface SpeedrunStep { seq: number; at: number; ward: number; source: SpeedrunSource; actions: SpeedrunAction[] }
export interface SpeedrunState { version: 1; economyVersion?: number; elapsed: number; finishedAt?: number; steps: SpeedrunStep[] }

export function newSpeedrun(): SpeedrunState {
  return { version: 1, economyVersion: ECONOMY_VERSION, elapsed: 0, steps: [{ seq: 1, at: 0, ward: 1, source: 'system', actions: [{ type: 'start', data: {} }] }] }
}

/** Keep every completed operation; batches represent a single bulk purchase or automation pass. */
export class SpeedrunRecorder {
  private pending?: SpeedrunAction[]
  private source: SpeedrunSource = 'player'
  constructor(private readonly state: () => { speedrun?: SpeedrunState; ward: number }) {}
  record(type: SpeedrunActionType, data: Record<string, unknown> = {}): void {
    if (!this.state().speedrun) return
    const action = { type, data: JSON.parse(JSON.stringify(data)) } as SpeedrunAction
    if (this.pending) {
      const prior = type === 'upgrade' ? this.pending.find(a => a.type === type && a.data.id === data.id) : undefined
      if (prior) {
        prior.data.to = data.to
        const costs = prior.data.cost as Record<string, string>, next = data.cost as Record<string, string>
        for (const [id, value] of Object.entries(next)) costs[id] = new Decimal(costs[id] ?? 0).add(value).toString()
      } else this.pending.push(action)
    } else this.append([action])
  }
  batch<T>(fn: () => T, source: SpeedrunSource = this.source): T {
    if (!this.state().speedrun || this.pending) return fn()
    const previous = this.source
    this.source = source; this.pending = []
    try { return fn() }
    finally {
      const actions = this.pending
      this.pending = undefined
      if (actions.length) this.append(actions)
      this.source = previous
    }
  }
  private append(actions: SpeedrunAction[]): void {
    const s = this.state(), run = s.speedrun
    if (run) run.steps.push({ seq: run.steps.length + 1, at: run.elapsed, ward: s.ward, source: this.source, actions })
  }
}

/** An invalid marked save is rejected rather than silently becoming an ordinary offline save. */
export function readSpeedrun(raw: unknown): SpeedrunState | undefined {
  if (raw === undefined) return undefined
  const r = raw as SpeedrunState
  const time = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
  if (!r || r.version !== 1 || !time(r.elapsed) || !Array.isArray(r.steps) || !r.steps.length ||
    (r.finishedAt !== undefined && (!time(r.finishedAt) || r.finishedAt > r.elapsed))) throw new Error('bad speedrun')
  let previous = 0
  for (const [i, step] of r.steps.entries()) {
    if (!step || step.seq !== i + 1 || !time(step.at) || step.at < previous || step.at > r.elapsed ||
      !Number.isInteger(step.ward) || step.ward < 1 || !['player', 'automation', 'system'].includes(step.source) ||
      !Array.isArray(step.actions) || !step.actions.length || step.actions.some(a => !a || typeof a.type !== 'string' ||
        !a.data || typeof a.data !== 'object' || Array.isArray(a.data))) throw new Error('bad speedrun step')
    previous = step.at
  }
  return r
}

export function speedrunTime(seconds: number): string {
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-7)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${pad(Math.floor(tenths / 36000))}:${pad(Math.floor(tenths / 600) % 60)}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`
}

/** Node order affects slot priority; positions and link IDs do not affect production. */
export function blueprintMeaning(bp: Blueprint): string {
  return JSON.stringify({ nodes: bp.nodes.map(n => ({ id: n.id, type: n.type, design: n.design,
    cfg: Object.fromEntries(Object.entries(n.cfg ?? {}).sort(([a], [b]) => a.localeCompare(b))) })),
  links: bp.links.map(({ from, fromPort, to, toPort }) => ({ from, fromPort, to, toPort })) })
}
