import { R } from '../../core/registry'
import { t } from '../../i18n'
import { game } from '../runtime'
import { ruleRevealed } from '../kit/contentVisibility'
import { ruleDesc } from '../kit/ruleText'
import { calculationText } from '../kit/calculations'
import { FUSION_RECIPES } from '../../core/elements'
import { PAINT_CAPS } from '../../core/paint/types'
import { spatialAbilityResearch } from '../../core/spatial/capabilities'

export type ReferenceSource = 'rules' | 'nodes' | 'spatialTools' | 'solids' | 'editorFunctions'
export interface MechanismReference { id: string; name: string; description: string; facts: string[] }
export const SPATIAL_TOOL_KEYS = ['select','point','segment','plane','circle','sphere','solid','planar','reference'].map(id=>'spatial.kind.'+id)
  .concat(['spherePlane','sphereSphere','triplePoint','circumsphere','insphere','planePoints','planeCircle','planeCenter','segmentPoints'].map(id=>'spatial.construct.'+id))
export const EDITOR_FUNCTION_KEYS = [['spatial.workPlane','spatial.workPlane.help'],['spatial.construct','spatial.construct.help'],['spatial.createGuide','spatial.guide.help'],['spatial.hideSelected','spatial.visibility.help'],['spatial.lockObject','spatial.editLocked.help'],['spatial.array','spatial.array.help'],['spatial.clip','spatial.clip.help'],['settings.sigilPreviews','settings.sigilPreviews.help'],['studio.solve','studio.solve.help']]

/** Definitions and search use the same registry data as the live controls. Never solve drawings here. */
export function mechanismReferences(source: ReferenceSource): MechanismReference[] {
  if (source === 'rules' || source === 'solids') return R.rules.all().filter(r => ruleRevealed(game, r.id) && (source === 'rules' || r.id.startsWith('core.space.'))).map(r => ({
    id: 'rule-' + r.id, name: t(r.nameKey), description: ruleDesc(r),
    facts: [r.id.startsWith('paint.')?t('wiki.catalog.paintSettlement'):t('wiki.catalog.phase', {phase:t('studio.phase.'+r.phase)}),t('wiki.catalog.discovery.'+r.discovery), ...(r.research&&R.research.has(r.research)?[t('wiki.catalog.research',{name:t(R.research.must(r.research).nameKey)})]:[])],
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
  return PAINT_CAPS.map((caps,i)=>[
    t(i===0?'wiki.coating.grade.entry':'rs.dimension.'+['entry','spheres','binary','solids','ternary','compound'][i]),
    String((i+1)*2), ...caps.map(v=>`${Number((v*100).toFixed(2))}%`),
  ])
}
