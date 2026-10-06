import Decimal from 'break_eternity.js'
import type { Blueprint } from '../graph/types'
import type { LeyState } from '../ley/ley'
import type { Game } from './game'
import { R } from '../registry'
import { topoOrder } from '../graph/solve'

export interface SupplyPlan { name: string; blueprint: Blueprint; ley: LeyState; source?: { node: string; design: string } }
export interface SupplySchedule { currency: string; eta: Decimal; phase: Decimal; missing: string[] }

/** Fixed saved configurations share physical equipment in time. No resources or
 * geometric abilities are inferred from a target or granted by this estimate. */
export function scheduleSupply(g: Game, cost: Record<string, Decimal>): SupplySchedule | undefined {
  if (!g.state.automation.supply || g.state.automation.supplyMode === 'weights' || !g.hasGrant('automation.queue')) return
  const needs = Object.entries(cost).flatMap(([id,c]) => { const n=c.sub(g.state.res[id]??0).max(0);return n.gt(0)?[{id,n}]:[] })
  if (!needs.length) return
  const plans = Object.entries(g.state.supplyPlans).filter(([,p]) => g.supplyPlanValid(p))
    .map(([currency,p])=>({currency,rates:g.supplyRates(p)}))
  const rates = Object.fromEntries(needs.map(({id})=>[id,plans.reduce((best,p)=>best.max(p.rates[id]??0),new Decimal(0))]))
  const missing = needs.filter(({id})=>!rates[id].gt(0)).map(({id})=>id)
  if (missing.length) return {currency:'',eta:new Decimal(Infinity),phase:new Decimal(Infinity),missing}
  const choices = plans.flatMap(p=> needs.flatMap(focus=> {
    const rate=p.rates[focus.id]??new Decimal(0)
    if (!rate.gt(0)) return []
    const phase=focus.n.div(rate)
    const remaining=needs.reduce((t,{id,n})=>t.add(n.sub((p.rates[id]??new Decimal(0)).mul(phase)).max(0).div(rates[id])),new Decimal(0))
    const together=needs.reduce((t,{id,n})=>t.max((p.rates[id]??new Decimal(0)).gt(0)?n.div(p.rates[id]):Infinity),new Decimal(0))
    return [{currency:p.currency,eta:phase.add(remaining).min(together),phase,missing:[]}]
  })).sort((a,b)=>a.eta.cmp(b.eta))
  const best=choices[0]
  // Retain the chosen phase while it remains equally good, so two pure resource
  // plans cannot bounce between incomplete currencies every half second.
  const current=choices.find(p=>p.currency===g.state.automation.supplyCurrency)
  return current && best && current.eta.lte(best.eta.mul(1.000001)) ? current : best
}

export function cleanSupplyPlans(raw: unknown): Record<string,SupplyPlan> {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(Object.entries(raw).flatMap(([id,p])=> {
    const plan=p as SupplyPlan
    if (!R.resources.has(id) || !plan || typeof plan.name!=='string' || !Array.isArray(plan.blueprint?.nodes) || !Array.isArray(plan.blueprint?.links)
      || !plan.ley || typeof plan.ley.pos!=='object' || !Array.isArray(plan.ley.lines)) return []
    if (plan.source && (typeof plan.source.node !== 'string' || typeof plan.source.design !== 'string')) return []
    const nodes=plan.blueprint.nodes
    if (nodes.some(n=>!n || typeof n.id!=='string')) return []
    const ids=new Set(nodes.map(n=>n.id))
    if (ids.size!==nodes.length || nodes.some(n=>!n || typeof n.id!=='string' || !R.nodes.has(n.type) || !Number.isFinite(n.x) || !Number.isFinite(n.y)
      || n.cfg && Object.values(n.cfg).some(v=>!Number.isFinite(v)))
      || plan.blueprint.links.some(l=>!l || typeof l.id!=='string' || !ids.has(l.from) || !ids.has(l.to) || typeof l.fromPort!=='string' || typeof l.toPort!=='string')) return []
    if (new Set(plan.blueprint.links.map(l=>l.id)).size!==plan.blueprint.links.length || topoOrder(plan.blueprint).length!==nodes.length) return []
    if (Object.values(plan.ley.pos).some(p=>!p || !Number.isFinite(p.x) || !Number.isFinite(p.y))
      || plan.ley.lines.some(l=>!l || !l.a || !l.b || [l.a.x,l.a.y,l.b.x,l.b.y].some(v=>!Number.isFinite(v)))) return []
    return [[id,JSON.parse(JSON.stringify(plan))]]
  }))
}

/** A 60-second schedule on the shared half-second clock. Only the chosen
 * configuration produces; nonlinear amplifier chains are never averaged first. */
function weightedSlots(g: Game): { currency: string; start: number; end: number }[] {
  if (!g.state.automation.supply || g.state.automation.supplyMode !== 'weights' || !g.hasGrant('automation.queue') || !g.familiarEnabled('fam.queue')) return []
  const plans = Object.entries(g.state.supplyPlans).filter(([id, p]) => g.supplyPlanValid(p) && (g.state.automation.supplyWeights[id] ?? 0) > 0)
  const total = plans.reduce((sum, [id]) => sum + g.state.automation.supplyWeights[id], 0)
  if (!(total > 0)) return []
  let end = 0, start = 0
  const slots = []
  for (let i = 0; i < plans.length; i++) {
    end = i === plans.length - 1 ? 60 : end + 60 * g.state.automation.supplyWeights[plans[i][0]] / total
    const boundary = Math.round(end * 2) / 2
    if (boundary > start) slots.push({ currency: plans[i][0], start, end: boundary })
    start = boundary
  }
  return slots
}

export function weightedSupply(g: Game): { currency: string; next: number } | undefined {
  const time = g.state.life.playTime, boundary = Math.round(time * 2) / 2
  const phase = (Math.abs(time - boundary) < 1e-8 ? boundary : time) % 60
  const slot = weightedSlots(g).find(s => phase < s.end)
  return slot && { currency: slot.currency, next: slot.end - phase }
}

/** Exact constant-investment ETA for the same piecewise delivery schedule,
 * including enormous horizons. Full cycles are advanced algebraically. */
export function weightedFunding(g: Game, cost: Record<string, Decimal>): { eta: Decimal; missing: string[] } | undefined {
  const schedule = weightedSlots(g)
  if (!schedule.length) return
  const needs = Object.entries(cost).map(([id, value]) => ({ id, n: value.sub(g.state.res[id] ?? 0).max(0) })).filter(x => x.n.gt(0))
  if (!needs.length) return { eta: new Decimal(0), missing: [] }
  const slots = schedule.map(s => ({ ...s, rates: g.supplyRates(g.state.supplyPlans[s.currency]) }))
  const income = Object.fromEntries(needs.map(({ id }) => [id, slots.reduce((sum, s) => sum.add((s.rates[id] ?? new Decimal(0)).mul(s.end - s.start)), new Decimal(0))]))
  const missing = needs.filter(({ id }) => !income[id].gt(0)).map(x => x.id)
  if (missing.length) return { eta: new Decimal(Infinity), missing }
  let eta = new Decimal(0)
  const advance = (phase: number) => {
    for (const slot of slots) {
      const dt = slot.end - Math.max(slot.start, phase)
      if (dt <= 0) continue
      const readyIn = needs.reduce((max, x) => max.max(x.n.lte(0) ? 0 : (slot.rates[x.id] ?? new Decimal(0)).gt(0) ? x.n.div(slot.rates[x.id]) : Infinity), new Decimal(0))
      if (readyIn.lte(dt)) { eta = eta.add(readyIn); return true }
      for (const x of needs) x.n = x.n.sub((slot.rates[x.id] ?? new Decimal(0)).mul(dt)).max(0)
      eta = eta.add(dt)
    }
    return false
  }
  if (advance(g.state.life.playTime % 60)) return { eta, missing }
  const cycles = needs.reduce((max, x) => max.max(x.n.div(income[x.id]).ceil().sub(1)), new Decimal(0))
  for (const x of needs) x.n = x.n.sub(income[x.id].mul(cycles)).max(0)
  eta = eta.add(cycles.mul(60))
  advance(0)
  return { eta, missing }
}
