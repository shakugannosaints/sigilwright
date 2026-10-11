import { Registry } from './registry'
import type { ConstructDef, NamedSigilDef, PrimitiveDef, RuleDef, TechniqueDef } from '../sigil/defs'
import type {
  FamiliarDef, NodeTypeDef, PrestigeDef, ResearchDef, ResourceDef, SnapSetDef, StarDef, StatDef, TrialDef, UpgradeDef, WardTierDef,
  StageProjectDef,
} from '../economy/types'
import type { CommandDef } from '../commands/types'
import type { GuideStepDef } from '../guide/types'
import type { LeyNamedDef, LeyRuleDef } from '../ley/ley'
import type { GlyphDef, HouseDef } from '../sigil/inscription'

/** All content registries. Content modules call the define* helpers; core systems read from R. */
export const R = {
  primitives: new Registry<PrimitiveDef>('primitive'),
  constructs: new Registry<ConstructDef>('construct'),
  rules: new Registry<RuleDef>('rule'),
  named: new Registry<NamedSigilDef>('named sigil'),
  techniques: new Registry<TechniqueDef>('technique'),
  resources: new Registry<ResourceDef>('resource'),
  stats: new Registry<StatDef>('stat'),
  upgrades: new Registry<UpgradeDef>('upgrade'),
  research: new Registry<ResearchDef>('research'),
  stars: new Registry<StarDef>('star'),
  familiars: new Registry<FamiliarDef>('familiar'),
  projects: new Registry<StageProjectDef>('stage project'),
  nodes: new Registry<NodeTypeDef>('node type'),
  prestige: new Registry<PrestigeDef>('prestige layer'),
  commands: new Registry<CommandDef>('command'),
  snapSets: new Registry<SnapSetDef>('snap set'),
  guide: new Registry<GuideStepDef>('guide step'),
  trials: new Registry<TrialDef>('trial'),
  wardTiers: new Registry<WardTierDef>('ward tier'),
  leyRules: new Registry<LeyRuleDef>('ley rule'),
  leyNamed: new Registry<LeyNamedDef>('ley configuration'),
  houses: new Registry<HouseDef>('inscription house'),
  glyphs: new Registry<GlyphDef>('glyph'),
}

export const definePrimitive = (d: PrimitiveDef) => R.primitives.register(d)
export const defineConstruct = (d: ConstructDef) => R.constructs.register(d)
export const defineRule = (d: RuleDef) => R.rules.register(d)
export const defineNamedSigil = (d: NamedSigilDef) => R.named.register(d)
export const defineResource = (d: ResourceDef) => R.resources.register(d)
export const defineStat = (d: StatDef) => R.stats.register(d)
export const defineUpgrade = (d: UpgradeDef) => R.upgrades.register(d)
export const defineResearch = (d: ResearchDef) => R.research.register(d)
export const defineStar = (d: StarDef) => R.stars.register(d)
export const defineFamiliar = (d: FamiliarDef) => R.familiars.register(d)
export const defineNodeType = (d: NodeTypeDef) => R.nodes.register(d)
export const definePrestigeLayer = (d: PrestigeDef) => R.prestige.register(d)
export const defineCommand = (d: CommandDef) => R.commands.register(d)
export const defineSnapSet = (d: SnapSetDef) => R.snapSets.register(d)
export const defineTechnique = (d: TechniqueDef) => R.techniques.register(d)
export const defineGuideStep = (d: GuideStepDef) => R.guide.register(d)
export const defineTrial = (d: TrialDef) => R.trials.register(d)
export const defineWardTier = (d: WardTierDef) => R.wardTiers.register(d)
export const defineLeyRule = (d: LeyRuleDef) => R.leyRules.register(d)
export const defineLeyNamed = (d: LeyNamedDef) => R.leyNamed.register(d)
export const defineHouse = (d: HouseDef) => R.houses.register(d)
export const defineGlyph = (d: GlyphDef) => R.glyphs.register(d)

/** Validate cross-references between registered content. Returns a list of problems. */
export function validateRegistry(): string[] {
  const errs: string[] = []
  const need = (reg: { has(id: string): boolean; kind: string }, id: string, from: string) => {
    if (!reg.has(id)) errs.push(`${from} → missing ${reg.kind} "${id}"`)
  }
  for (const p of R.primitives.all()) if (p.unlock) need(R.research, p.unlock, `primitive ${p.id}`)
  for (const c of R.constructs.all()) {
    if (c.unlock && !R.research.has(c.unlock) && !R.techniques.has(c.unlock)) errs.push(`construct ${c.id} → missing research or technique "${c.unlock}"`)
  }
  for (const t of R.techniques.all()) {
    for (const q of t.requires ?? []) need(R.techniques, q, `technique ${t.id}`)
    for (const id of t.grants.constructs ?? []) need(R.constructs, id, `technique ${t.id}`)
  }
  for (const x of R.snapSets.all()) if (x.unlock) need(R.research, x.unlock.research, `snap set ${x.id}`)
  for (const r of R.rules.all()) if (r.research) need(R.research, r.research, `rule ${r.id}`)
  for (const r of R.research.all()) {
    for (const q of r.requires) need(R.research, q, `research ${r.id}`)
    for (const q of Object.keys(r.requiresLevels ?? {})) need(R.research, q, `research ${r.id}`)
    if (r.gateRule) need(R.rules, r.gateRule, `research ${r.id}`)
    for (const id of r.unlocks.prims ?? []) need(R.primitives, id, `research ${r.id}`)
    for (const id of r.unlocks.constructs ?? []) need(R.constructs, id, `research ${r.id}`)
    for (const id of r.unlocks.rules ?? []) need(R.rules, id, `research ${r.id}`)
    for (const id of r.unlocks.nodes ?? []) need(R.nodes, id, `research ${r.id}`)
    const currencies = new Set(Object.keys(r.cost))
    if (r.costAt) for (let level = 0; level < (r.levels ?? 1); level++)
      for (const cur of Object.keys(r.costAt(level))) currencies.add(cur)
    for (const cur of currencies) need(R.resources, cur, `research ${r.id}`)
  }
  for (const u of R.upgrades.all()) need(R.resources, u.currency, `upgrade ${u.id}`)
  for (const s of R.stars.all()) for (const q of s.requires) need(R.stars, q, `star ${s.id}`)
  for (const f of R.familiars.all()) if (f.upgrade) need(R.upgrades, f.upgrade, `familiar ${f.id}`)
  for (const t of R.trials.all()) {
    for (const p of t.prims ?? []) need(R.primitives, p, `trial ${t.id}`)
    for (const id of t.requires ?? []) need(R.research, id, `trial ${t.id}`)
  }
  return errs
}
