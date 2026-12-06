import { LEY_SETTLEMENT } from '../../core/ley/support'
import { PAINT_STARS } from '../../core/paint/stars'
import { R } from '../../core/registry'
import { BAL } from '../../content/economy/balance'
import { t } from '../../i18n'
import { MAX_LOOP_COMMANDS, MAX_LOOP_ITERATIONS, MAX_LOOP_SHAPES } from '../../core/commands/script'
import { OVERLAP_FREE, OVERLAP_RETAIN } from '../../core/sigil/overlap'
import { fmtPct } from '../../core/math/format'
import { INK_FEED_REFERENCE } from '../../core/ink/production'
import { inkCoverage } from '../../core/ink/progression'
import { AMPLIFIER_INK_GAIN } from '../../core/ink/pigment'
import { PROCESSING, PROCESSING_METHODS, PROCESSING_SPATIAL, PROCESSING_SPATIAL_LAWS } from '../../core/ink/processing'
import { DOMAIN_LIMITS } from '../../core/geometry/work-domains'
import { REGION_GAIN, REGION_LIMITS } from '../../core/geometry/regions'
import { REGION_COLOR } from '../../core/ink/region-color'
import { calculationText } from '../kit/calculations'
import { GLOSSARY } from '../kit/glossary'
import { WIKI_ENTRIES, WIKI_GROUPS, type WikiBlock, type WikiEntry } from './wikiCatalog'
import { game } from '../runtime'
import { commandAvailable, glossaryAvailable } from '../kit/contentVisibility'
import { mechanismReferences, fusionRecipeRows, paintProgressRows, paintBranchRows } from './mechanismReference'
import { PAINT_COEFFICIENTS, paintCoefficient } from '../../core/paint/types'
import { LEY_SHARE_LINE_LIMIT } from '../../core/ley/share'
import { LEY_PRESET_LIMIT } from '../../core/ley/presets'
import { exampleForRule, referenceExamples } from './referenceExamples'

export const wikiGlossary = (ids?: readonly string[]) => (ids ? ids.map(id => GLOSSARY.find(entry => entry.id === id)!) : GLOSSARY)
  .filter(entry => glossaryAvailable(game, entry))
export const wikiCommands = () => R.commands.all().filter(command => commandAvailable(game, command.id))

/** Only balance constants and reference text; browsing never asks Game to solve. */
export function wikiText(key: string): string {
  const coefficient = /^wiki\.coating\.coefficient\.(\w+)\.(base|step|max)$/.exec(key)
  if(coefficient&&coefficient[1] in PAINT_COEFFICIENTS){
    const law=coefficient[1] as keyof typeof PAINT_COEFFICIENTS
    const targets=[...new Set(PAINT_STARS.flatMap(star=>star.targets[law]===undefined?[]:[star.targets[law]!]))].sort((a,b)=>a-b)
    const display=(v:number)=>Number(v.toFixed(4))
    return t(key,{value:coefficient[2]==='step'?targets.map(display).join(' → '):display(coefficient[2]==='base'?targets[0]:targets.at(-1)!)})
  }
  // Construction-law articles reuse the analysis name and definition.
  const lawKey = /^wiki\.processing\.(?:method\.[\w-]+|spatial\.(?:rooms|weave|hole|compound))$/.test(key)
    ? key.slice('wiki.'.length) : undefined
  return t(key, { iterations: MAX_LOOP_ITERATIONS, commands: MAX_LOOP_COMMANDS, shapes: MAX_LOOP_SHAPES,
    ...(key === 'wiki.album.grades' ? {
      albumGrades: BAL.ch6.album.stageRatios.map(value => fmtPct(value)).join(' / '),
      albumShares: BAL.ch6.album.stageShares.map(value => fmtPct(value)).join(' / '),
    } : {}),
    ...(key === 'curve.requirements' ? { p: game.stats.get('unity.designP') } : {}),
    ampFullDepth:BAL.v9.amplifier.fullDepth,
    ampChainLimit:Math.max(...BAL.v7.chain.map(step=>step.depth)),
    ampEfficiencies:[BAL.v9.amplifier.efficiency,...BAL.v9.amplifier.tuning.map(step=>step.efficiency)].map(value=>fmtPct(value)).join(' → '),
    ampFollowLevels:BAL.v6.follow.map(value=>fmtPct(value,3)).join(' → '),
    coreNext:paintCoefficient({version:1,mode:'planar',grade:1,budget:8,colors:[],laws:[],levels:{core:1}},'core'),
    coreNextRate:Number((100*(1+paintCoefficient({version:1,mode:'planar',grade:1,budget:8,colors:[],laws:[],levels:{core:1}},'core'))).toFixed(3)),
    coreNextDelta:Number(((paintCoefficient({version:1,mode:'planar',grade:1,budget:8,colors:[],laws:[],levels:{core:1}},'core')-.15)/1.15*100).toFixed(2)),
    ...(lawKey ? { name: lawKey, description: `${lawKey}.desc` } : {}),
    free: OVERLAP_FREE, from: OVERLAP_FREE + 1, retain: OVERLAP_RETAIN,
    overlapNext: OVERLAP_FREE + 2, freeGroup: OVERLAP_FREE + 1, taxedGroup: OVERLAP_FREE + 2,
    overlapRetain: fmtPct(OVERLAP_RETAIN), overlapNextRetain: fmtPct(OVERLAP_RETAIN ** 2),
    ...(key === 'ley.share.help' ? { max: LEY_SHARE_LINE_LIMIT } : key === 'ley.preset.help' ? { n: LEY_PRESET_LIMIT } : {}),
    length: inkCoverage(game).toFixed(3), feedReference: INK_FEED_REFERENCE, amplifierInkGain: AMPLIFIER_INK_GAIN,
    leyLine: Number((BAL.ch5.rules.line * BAL.ch5.supportScale.line).toPrecision(4)), leyCross: BAL.ch5.rules.cross - 1,
    leyRatio: Number((BAL.ch5.rules.ratio * BAL.ch5.supportScale.ratio).toPrecision(4)), leyRatioTol: BAL.ch5.rules.ratioTol * 100,
    leySupportCap: BAL.ch5.supportCap, leyRadius: LEY_SETTLEMENT.radius, leyOverlap: LEY_SETTLEMENT.overlap, leyScale: LEY_SETTLEMENT.scale,
    regionGain: REGION_GAIN, processingDensity: REGION_COLOR.density,
    processingReference: PROCESSING.reference, regionPaths: REGION_LIMITS.paths,
    processingGeometry:PROCESSING.methodGeometry,processingColor:PROCESSING.methodColor,
    spatialSame:PROCESSING_SPATIAL.same,spatialOpposite:PROCESSING_SPATIAL.opposite,
    ...Object.fromEntries(PROCESSING_SPATIAL_LAWS.flatMap(l=>[[l.id+'Speed',l.speed],[l.id+'Yield',l.yield]])),
    workOutlines:DOMAIN_LIMITS.outlines,workEdges:DOMAIN_LIMITS.edges,workFaces:DOMAIN_LIMITS.faces,
    ...Object.fromEntries(PROCESSING_METHODS.flatMap(m=>{
      const key=m.id.replace(/-([a-z])/g,(_match,letter:string)=>letter.toUpperCase())
      return [[key+'Speed',m.speed],[key+'Yield',m.yield]]
    })),
    regionEdges: REGION_LIMITS.edges, regionIntersections: REGION_LIMITS.intersections,
    colorAffinityGain: REGION_COLOR.affinity, colorPhaseGain: REGION_COLOR.phase, colorHarmonyGain: REGION_COLOR.harmony })
}
export function wikiBlockText(block: WikiBlock): string {
  switch (block.kind) {
    case 'text': case 'note': case 'formula': return wikiText(block.key)
    case 'code': return block.value
    case 'calculation': return calculationText(block.id) ?? ''
    case 'steps': return block.items.map(wikiText).join(' ')
    case 'table': return [...block.headers, ...block.rows.flat()].map(wikiText).join(' ')
    case 'commands': return wikiCommands().map(c => `${c.verbs.join(' ')} ${c.syntax} ${t(c.descKey)}`).join(' ')
    case 'glossary': return wikiGlossary(block.ids).map(entry => [entry.name, entry.body, ...(!block.ids ? [calculationText(entry.id)] : [])].join(' ')).join(' ')
    case 'reference': return mechanismReferences(block.source).map(entry=>[entry.name,entry.description,...entry.facts,entry.id.startsWith('rule-')?t(exampleForRule(entry.id.slice(5))?.note??'wiki.example.method'):''].join(' ')).join(' ')
    case 'example': {const example=referenceExamples().find(e=>e.id===block.id);return example?t(example.note):''}
    case 'leySpellcraft': return `${t(`wiki.spellcraft.example.${block.id}`)} ${t(`wiki.spellcraft.example.caption.${block.id}`)}`
    case 'recommendation': return t('recommend.help')
    case 'recipes': return fusionRecipeRows().flat().join(' ')
    case 'paintBranches': return paintBranchRows().flat().join(' ')
    case 'paintProgress': return paintProgressRows().flat().join(' ')
  }
}
export function wikiEntryText(entry: WikiEntry): string {
  return [wikiText(entry.title), wikiText(entry.intro),
    ...entry.sections.flatMap(section => [wikiText(section.title), ...section.blocks.map(wikiBlockText)])].join(' ')
}
const normal = (s: string) => s.normalize('NFKC').toLowerCase()
export function searchWiki(query: string): WikiEntry[] {
  const words = normal(query).trim().split(/\s+/).filter(Boolean)
  if (!words.length) return WIKI_ENTRIES
  const matches = WIKI_ENTRIES.filter(entry => {
    const group = WIKI_GROUPS.find(g => g.id === entry.group)!
    const text = normal(`${wikiText(group.title)} ${wikiEntryText(entry)}`)
    return words.every(word => text.includes(word))
  })
  return matches.sort((a, b) => Number(words.every(w => normal(wikiText(b.title)).includes(w))) - Number(words.every(w => normal(wikiText(a.title)).includes(w))))
}
