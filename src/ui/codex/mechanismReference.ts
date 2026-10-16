import { R } from '../../core/registry'
import { t,listSeparator } from '../../i18n'
import { game } from '../runtime'
import { ruleRevealed,ruleHintAvailable,researchExplanationAvailable } from '../kit/contentVisibility'
import { ruleDesc } from '../kit/ruleText'
import { calculationText } from '../kit/calculations'
import { FUSION_RECIPES } from '../../core/elements'
import { PLANAR_PAINT_CAPS } from '../../core/paint/types'
import type { PaintLaw } from '../../core/paint/types'
import { paintLawStar } from '../../core/paint/stars'
import { spatialAbilityResearch } from '../../core/spatial/capabilities'
import { researchFlagText,researchDescription } from '../kit/researchRequirements'
import { referenceTargetForRule, useWikiReference, type WikiTarget } from './wikiReference'

export type ReferenceSource = 'rules' | 'research' | 'named' | 'ley' | 'nodes' | 'spatialTools' | 'solids' | 'editorFunctions'
export interface MechanismReference { id: string; name: string; description: string; facts: string[]; related?: WikiTarget[]; available?:boolean }
export const SPATIAL_TOOL_KEYS = ['select','point','segment','plane','circle','sphere','solid','planar','reference'].map(id=>'spatial.kind.'+id)
  .concat(['spherePlane','sphereSphere','triplePoint','circumsphere','insphere','planePoints','planeCircle','planeCenter','segmentPoints'].map(id=>'spatial.construct.'+id))
export const EDITOR_FUNCTION_KEYS = [['spatial.workPlane','spatial.workPlane.help'],['spatial.construct','spatial.construct.help'],['spatial.createGuide','spatial.guide.help'],['spatial.hideSelected','spatial.visibility.help'],['spatial.lockObject','spatial.editLocked.help'],['spatial.array','spatial.array.help'],['spatial.clip','spatial.clip.help'],['settings.sigilPreviews','settings.sigilPreviews.help'],['studio.solve','studio.solve.help']]

/** Definitions and search use the same registry data as the live controls. Never solve drawings here. */
export function mechanismReferences(source: ReferenceSource): MechanismReference[] {
  const reading=useWikiReference.getState().reading,requested=(article:string,prefix:string,id:string)=>reading?.id===article&&reading.section===prefix+id
  if(source==='named')return R.named.all().filter(n=>game.namedDiscovered(n.id)||game.namedCollected(n.id)).map(n=>({id:'named-'+n.id,name:t(n.nameKey),description:t(n.descKey),facts:[]}))
  if(source==='ley')return [
    ...R.leyRules.all().map(r=>({id:'ley-'+r.id,name:t(r.nameKey),description:t(r.nameKey+'.desc',r.params?.(game.leyCtx())),facts:[]})),
    ...R.leyNamed.all().filter(r=>game.namedDiscovered(r.id,true)||game.namedCollected(r.id,true)).map(r=>({id:'ley-named-'+r.id,name:t(r.nameKey),description:t(r.flavorKey??r.nameKey),facts:[]})),
  ]
  if(source==='research')return R.research.all().filter(r=>!r.disabled&&!r.retired&&(game.researchVisible(r.id)||game.researchDiscovered(r.id)||requested('research-reference','research-',r.id))).map(r=>!game.researchVisible(r.id)&&!game.researchDiscovered(r.id)?{
    id:'research-'+r.id,name:t(r.gateRule?'codex.veiled.rule':'codex.veiled'),description:t(r.gateRule?'codex.veiled.rule.help':'codex.veiled.help'),facts:[],available:false,
  }:({
    id:'research-'+r.id,name:t(r.nameKey),description:researchExplanationAvailable(game,r.id)?researchDescription(r.id):t('codex.description.locked'),
    facts:[t('wiki.catalog.researchRequires',{names:r.requires.map(id=>t(R.research.must(id).nameKey)).join(listSeparator())||t('codex.relation.none')}),
      ...(r.requiresPractice?[t('dimension.practice.required',{name:t('dimension.practice.'+r.requiresPractice)})]:[]),
      ...(r.requiresFlag?[researchFlagText(r.requiresFlag,'scientific')]:[])],
    related:[...new Set([...(r.unlocks.rules??[]),...R.rules.all().filter(rule=>rule.research===r.id).map(rule=>rule.id),...(r.gateRule?[r.gateRule]:[])])].filter(id=>ruleRevealed(game,id)).map(referenceTargetForRule),
  }))
  if (source === 'rules' || source === 'solids') return R.rules.all().filter(r => (ruleRevealed(game, r.id)||source==='rules'&&requested('law-reference','rule-',r.id)) && (source === 'rules' || r.id.startsWith('core.space.'))).map(r => !ruleRevealed(game,r.id)?{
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
  return SPATIAL_TOOL_KEYS.map(key=>{
    const ability=key.replace('spatial.kind.','').replace('spatial.construct.','construct.'),research=spatialAbilityResearch(ability==='solid'?'solid.tetrahedron':ability)
    return {id:'tool-'+key,name:t(key),description:t(key+'.help'),facts:ability==='select'?[]:[t('wiki.catalog.research',{name:t(R.research.must(research).nameKey)})]}
  })
}
export function fusionRecipeRows(): string[][] {
  return FUSION_RECIPES.map(recipe=>[
    recipe.ingredients.map(i=>`${t('res.'+i.element)} × ${i.amount}`).join(' + '),
    `${t('res.'+recipe.product)} × ${recipe.yield}`,
    t(recipe.ingredients.length===3?'rs.dimension.ternaryDirect':recipe.ingredients.some(i=>!['fire','earth','water','wind'].includes(i.element))?'rs.dimension.ternaryMixed':recipe.research?'rs.dimension.binary':'node.fusion'),
  ])
}
export function paintProgressRows(): string[][] {
  return PLANAR_PAINT_CAPS.map((caps,i)=>[
    t('wiki.coating.progression.stage.'+(i+1)),
    String((i+1)*2), ...caps.map(v=>`${Number((v*100).toFixed(2))}%`),
  ])
}
