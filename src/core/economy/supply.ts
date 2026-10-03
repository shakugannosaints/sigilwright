import Decimal from 'break_eternity.js'
import type { Blueprint } from '../graph/types'
import type { LeyState } from '../ley/ley'
import type { Game } from './game'
import { R } from '../registry'
import { topoOrder } from '../graph/solve'

export interface SupplyPlan { name: string; blueprint: Blueprint; ley: LeyState }
export interface SupplySchedule { currency: string; eta: Decimal; phase: Decimal; missing: string[] }

/** Fixed saved configurations share physical equipment in time. No resources or
 * geometric abilities are inferred from a target or granted by this estimate. */
export function scheduleSupply(g: Game, cost: Record<string, Decimal>): SupplySchedule | undefined {
  if (!g.state.automation.supply || !g.hasGrant('automation.queue')) return
  const needs = Object.entries(cost).flatMap(([id,c]) => { const n=c.sub(g.state.res[id]??0).max(0);return n.gt(0)?[{id,n}]:[] })
  if (!needs.length) return
  const plans = Object.entries(g.state.supplyPlans).filter(([,p]) => g.supplyPlanValid(p))
    .map(([currency,p])=>({currency,rates:g.supplyRates(p)}))
  const rates = Object.fromEntries(needs.map(({id})=>[id,plans.reduce((best,p)=>best.max(p.rates[id]??0),new Decimal(0))]))
  const missing = needs.filter(({id})=>!rates[id].gt(0)).map(({id})=>id)
  if (missing.length) return {currency:'',eta:new Decimal(Infinity),phase:new Decimal(Infinity),missing}
  const choices = plans.flatMap(p=> {
    const focus=needs.find(n=>n.id===p.currency), rate=p.rates[p.currency]??new Decimal(0)
    if (!focus || !rate.gt(0)) return []
    const phase=focus.n.div(rate)
    const remaining=needs.reduce((t,{id,n})=>t.add(n.sub((p.rates[id]??new Decimal(0)).mul(phase)).max(0).div(rates[id])),new Decimal(0))
    const together=needs.reduce((t,{id,n})=>t.max((p.rates[id]??new Decimal(0)).gt(0)?n.div(p.rates[id]):Infinity),new Decimal(0))
    return [{currency:p.currency,eta:phase.add(remaining).min(together),phase,missing:[]}]
  }).sort((a,b)=>a.eta.cmp(b.eta))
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
