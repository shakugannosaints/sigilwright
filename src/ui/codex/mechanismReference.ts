import { R } from '../../core/registry'
import { t,listSeparator } from '../../i18n'
import { game } from '../runtime'
import { ruleRevealed,ruleHintAvailable,researchExplanationAvailable } from '../kit/contentVisibility'
import { leyRuleDesc, ruleDesc } from '../kit/ruleText'
import { calculationText } from '../kit/calculations'
import { FUSION_RECIPES } from '../../core/elements'
import { PLANAR_PAINT_CAPS } from '../../core/paint/types'
import type { PaintLaw } from '../../core/paint/types'
import { PAINT_STARS, isPaintSky, paintLawStar, paintStarParams } from '../../core/paint/stars'
import { researchFlagText,researchDescription } from '../kit/researchRequirements'
import { referenceTargetForRule, useWikiReference, type WikiTarget } from './wikiReference'
import { visibleNamed } from '../../core/sigil/named-visibility'
import { curioRewardText, namedBonusText } from '../curio'
import { fmt } from '../../core/math/format'
import type { ResearchDef } from '../../core/economy/types'

function researchConditions(r: ResearchDef): string[] {
  const prerequisites = new Set([...r.requires, ...Object.keys(r.requiresLevels ?? {})])
  if (r.visibleAfterResearch) prerequisites.add(r.visibleAfterResearch)
  const names = [...prerequisites].map(id => {
    const q = R.research.must(id)
    const name = game.researchVisible(id) || game.researchDiscovered(id) ? t(q.nameKey) : t(q.gateRule ? 'codex.veiled.rule' : 'codex.veiled')
    const level = r.requiresLevels?.[id]
    return level ? t('ui.text.4b6aec69f0', { p0: name, p1: level }) : name
  })
  const flags = new Set([r.visibleAfter, r.requiresFlag, r.campaign === 'coating' ? 'ending' : undefined])
  const facts = names.length ? [t('wiki.catalog.researchRequires', { names: names.join(listSeparator()) })] : []
  if (r.tier && r.tier > 1) facts.push(t('codex.discovery.stage', { name: 'ward.' + r.tier }))
  if (r.gateRule) facts.push(ruleRevealed(game, r.gateRule) ? t('codex.requirement.rule', { name: R.rules.must(r.gateRule).nameKey }) : t('codex.veiled.rule.help'))
  for (const flag of flags) if (flag) facts.push(researchFlagText(flag, 'scientific'))
  if (r.levelCap && r.levels) {
    const limit = game.researchLimit(r.id)
    if (limit < r.levels) facts.push(t('coating.phaseLimit', { n: limit, max: r.levels }))
  }
  return facts
}

export type ReferenceSource = 'rules' | 'research' | 'upgrades' | 'stars' | 'familiars' | 'named' | 'ley' | 'nodes' | 'editorFunctions'
export interface MechanismReference { id: string; name: string; description: string; facts: string[]; related?: WikiTarget[]; available?:boolean }
export const EDITOR_FUNCTION_KEYS = [['settings.sigilPreviews','settings.sigilPreviews.help'],['settings.wikiPreviews','settings.wikiPreviews.help'],['studio.solve','studio.solve.help']]

/** Definitions and search use the same registry data as the live controls. Never solve drawings here. */
export function mechanismReferences(source: ReferenceSource): MechanismReference[] {
  const reading=useWikiReference.getState().reading,requested=(article:string,prefix:string,id:string)=>reading?.id===article&&reading.section===prefix+id
  if (source === 'upgrades') return R.upgrades.all().filter(u => u.visible(game.state)).sort((a,b) => a.order-b.order).map(u => {
    const level = game.state.upgrades[u.id] ?? 0
    const effect = u.show(level)
    const facts = [t('wiki.catalog.group', { name: t('up.tab.' + u.group) }),
      t('wiki.catalog.levelEffect', { level, effect: effect.cur })]
    if (game.upgradeReady(u.id)) facts.push(t('wiki.catalog.nextUpgrade', {
      effect: effect.next, cost: fmt(game.upgradeCost(u.id)), resource: t('res.' + u.currency),
    }))
    else if (game.upgradeMaxed(u.id)) facts.push(t('up.maxed'))
    else if (u.lockedKey) facts.push(t(u.lockedKey))
    return { id: 'upgrade-' + u.id, name: t(u.nameKey), description: t(u.descKey), facts }
  })
  if (source === 'stars') return R.stars.all().filter(s => game.skyOpen(s.sky ?? 'I') || game.state.stars.includes(s.id)).map(s => {
    const learned = game.state.starHistory.includes(s.id)
    const sky = s.sky ?? 'I'
    const facts = [t('wiki.catalog.group', { name: t('stars.sky.' + sky) }),
      t('wiki.catalog.starCost', { cost: fmt(game.starCost(s.id)), resource: t('res.' + game.starCurrency(s.id)) })]
    if (s.requires.length) facts.push(t('stars.needStars', { names: s.requires.map(id => t(R.stars.must(id).nameKey)).join(listSeparator()) }))
    if (s.tier && s.tier > 1 && !(learned && isPaintSky(sky))) facts.push(t('stars.needTier', { tier: s.tier }))
    if (!learned) {
      if (s.requiresResearch?.length) facts.push(t('stars.needResearch', { names: s.requiresResearch.map(id => t(R.research.must(id).nameKey)).join(listSeparator()) }))
      for (const flag of [s.requiresFlag, ...(s.requiresFlags ?? [])]) if (flag) facts.push(researchFlagText(flag, 'scientific'))
    }
    return { id: 'star-' + s.id, name: t(s.nameKey), description: t(s.descKey, paintStarParams(s.id)), facts }
  })
  if(source==='familiars')return R.familiars.all().filter(f=>game.hasGrant(f.grant)).map(f=>({id:'familiar-'+f.id,name:t(f.nameKey),description:t(f.descKey),facts:[]}))
  if(source==='named')return visibleNamed({...game.state.namedDiscoveries,...game.state.named}).map(n=>({
    id:'named-'+n.id,name:t(n.nameKey),description:t(n.descKey),facts:[
      ...(!n.minor?[t('wiki.named.detail.'+n.id)]:[]),
      t('wiki.named.category',{name:t(n.minor?'codex.named.curio':'codex.named.major')}),
      t('wiki.named.tools',{names:n.progress.primitives.map(p=>t(R.primitives.must(p).nameKey)).join(listSeparator())}),
      t('wiki.named.reward',{reward:n.minor?curioRewardText(n.minor.reward):namedBonusText(n.id)}),
      t(game.namedCollected(n.id)?'named.collection.collected':game.namedDiscovered(n.id)?'wiki.named.discovered':'wiki.named.unobserved'),
    ],
  }))
  if(source==='ley')return [
    ...R.leyRules.all().map(r=>({id:'ley-'+r.id,name:t(r.nameKey),description:leyRuleDesc(r),facts:[]})),
    ...R.leyNamed.all().map(r=>({id:'ley-named-'+r.id,name:t(r.nameKey),description:t(r.nameKey+'.desc'),facts:[
      t('wiki.named.category',{name:t(r.minor?'wiki.named.leyCurio':'wiki.named.leyFigure')}),
      t('wiki.named.leyTools'),
      ...(r.pattern?[t('wiki.named.leyPattern',{points:r.pattern.pointCount,lines:r.pattern.memberships.length})]:[]),
      r.minor?t('wiki.named.reward',{reward:curioRewardText(r.minor.reward)}):t('wiki.named.leyWeight',{weight:fmt(r.weight)}),
      t(game.namedCollected(r.id,true)?'named.collection.collected':game.namedDiscovered(r.id,true)?'wiki.named.discovered':'wiki.named.unobserved'),
    ]})),
  ]
  if(source==='research')return R.research.all().filter(r=>!r.disabled&&!r.retired&&(game.researchVisible(r.id)||game.researchDiscovered(r.id)||requested('research-reference','research-',r.id))).map(r=>!game.researchVisible(r.id)&&!game.researchDiscovered(r.id)?{
    id:'research-'+r.id,name:t(r.gateRule?'codex.veiled.rule':'codex.veiled'),description:t(r.gateRule?'codex.veiled.rule.help':'codex.veiled.help'),facts:[],available:false,
  }:({
    id:'research-'+r.id,name:t(r.nameKey),description:researchExplanationAvailable(game,r.id)?researchDescription(r.id):t('codex.description.locked'),
    facts:researchConditions(r),
    related:[...new Set([...(r.unlocks.rules??[]),...R.rules.all().filter(rule=>rule.research===r.id).map(rule=>rule.id),...(r.gateRule?[r.gateRule]:[])])].filter(id=>ruleRevealed(game,id)).map(referenceTargetForRule),
  }))
  if (source === 'rules') return R.rules.all().filter(r => (ruleRevealed(game, r.id)||source==='rules'&&requested('law-reference','rule-',r.id))).map(r => !ruleRevealed(game,r.id)?{
    id:'rule-'+r.id,name:t('codex.rule.unknown'),description:ruleHintAvailable(game,r.id)?t(r.hintKey??'codex.rule.hint.'+r.phase):t('codex.description.locked'),facts:[],available:false,
  }:({
    id: 'rule-' + r.id, name: t(r.nameKey), description: ruleDesc(r),
    facts: [r.id.startsWith('paint.')?t('wiki.catalog.paintSettlement'):t('wiki.catalog.phase', {phase:t('studio.phase.'+r.phase)}),
      ...(r.id.startsWith('paint.')?[t('wiki.catalog.star',{name:t(R.stars.must(paintLawStar(r.id.slice(6) as PaintLaw)!).nameKey)})]
        :[t('wiki.catalog.discovery.'+r.discovery),...(r.research&&R.research.has(r.research)?[t('wiki.catalog.research',{name:t(R.research.must(r.research).nameKey)})]:[])])],
  }))
  if (source === 'nodes') return R.nodes.all().filter(n => game.isUnlocked('node', n.id)).map(n => {
    const calculation=calculationText(n.id==='sigil'?'generator':['splitter','merger'].includes(n.id)?'routing':n.id)
    return {id:'node-'+n.id, name:t(n.nameKey), description:t(n.descKey), facts:[t('wiki.catalog.slots',{n:Number(n.usesSlot)}), ...(calculation?[calculation]:[])]}
  })
  if(source==='editorFunctions')return EDITOR_FUNCTION_KEYS.map(([name,body])=>({id:'tool-'+name,name:t(name),description:t(body),facts:[]}))
  return []
}
export function fusionRecipeRows(): string[][] {
  return FUSION_RECIPES.map(recipe=>[
    recipe.ingredients.map(i=>`${t('res.'+i.element)} × ${i.amount}`).join(' + '),
    `${t('res.'+recipe.product)} × ${recipe.yield}`,
    ['r.fusion', ...(recipe.research ? [recipe.research] : [])].map(id => t(R.research.must(id).nameKey)).join(listSeparator()),
  ])
}
export function paintProgressRows(): string[][] {
  return PLANAR_PAINT_CAPS.map((caps,i)=>[
    t('wiki.coating.progression.stage.'+(i+1)),
    String([8,12,18,26,36,48][i]), ...caps.map(v=>`${Number((v*100).toFixed(2))}%`),
  ])
}

/** Same names, targets and prerequisites as the live chart. */
export function paintBranchRows(): string[][] {
  return PAINT_STARS.map(s => [t('star.'+s.id),t('coating.stage.'+s.stage),
    t('star.'+s.id+'.desc',paintStarParams(s.id)),
    [...s.requires.map(id=>t(R.stars.must(id).nameKey)),...s.research.map(id=>t(R.research.must(id).nameKey)),...s.flags.map(flag=>researchFlagText(flag,'scientific'))].join(listSeparator())])
}
