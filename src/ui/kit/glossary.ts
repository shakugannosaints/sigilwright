import { getLocale, hasKey, t } from '../../i18n'
import { PAINT_LAWS } from '../../core/paint/types'
import { ELEMENTS } from '../../core/sigil/types'
import { R } from '../../core/registry'
import { ruleDesc } from './ruleText'
/** Player-facing definitions. Keep these concrete; numbers and current bonuses belong in the live panels. */
export interface GlossaryEntry { id: string; nameKey: string; bodyKey: string; name: string; aliases: readonly string[]; body: string }
const entry = (id: string, nameKey: string, bodyKey: string, ...aliases: string[]): GlossaryEntry => ({ id, nameKey, get bodyKey() {
  const rule = nameKey.startsWith('rule.') && R.rules.get(nameKey.slice(5))
  return rule ? rule.descKey : bodyKey
}, get name() { return t(nameKey) }, get body() {
  const rule = nameKey.startsWith('rule.') && R.rules.get(nameKey.slice(5))
  return rule ? ruleDesc(rule) : t(bodyKey)
}, get aliases() { return [...new Set([t(nameKey), ...aliases.map(a => hasKey(a) ? t(a) : a)])] } })
export const LEY_REWARD_TERMS: readonly GlossaryEntry[] = [
  ...['strength', 'share', 'score', 'track', 'partner', 'shared', 'factor', 'familyFactor', 'multiplier'].map(id => entry(`ley.${id}`, `glossary.ley.${id}.name`, `glossary.ley.${id}.body`)),
  entry('ley.occupancy', 'ley.occupancy', 'ley.occupancy.help'),
  entry('ley.mean', 'ley.mean', 'ley.mean.help'),
]
export const LEY_TOOL_TERMS: readonly GlossaryEntry[] = ['line', 'segment', 'tangent', 'arc']
  .map(id => entry(`leyTool.${id}`, `ley.tool.${id}`, `ley.tool.${id}.help`))
export const GLOSSARY: readonly GlossaryEntry[] = [
  ...R.named.all().map(n => entry(n.id, n.nameKey, n.descKey)),
  ...R.leyNamed.all().map(n => entry('leyNamed.' + n.id, n.nameKey, n.nameKey + '.desc')),
  ...LEY_REWARD_TERMS,
  ...LEY_TOOL_TERMS,
  entry('leySpellcraft', 'ley.spellcraft.title', 'ley.spellcraft.help'),
  entry('leySpellcraft.tangent', 'ley.spellcraft.tangent', 'ley.spellcraft.tangent.help', 'ley.relation.tangent', 'ley.relation.paired'),
  ...['orbit', 'junction'].map(id => entry(`leySpellcraft.${id}`, `ley.spellcraft.${id}`, `ley.spellcraft.${id}.help`)),
  entry('leySpellcraft.radial', 'ley.relation.radial', 'ley.spellcraft.radial.help'),
  entry('regionFill','paint.editor.fill','glossary.regionFill.body'),
  entry('strokePaint','paint.editor.stroke','glossary.strokePaint.body'),
  entry('coating','coating.title','coating.help'),
  entry('paintQuota','glossary.paintQuota.name','glossary.paintQuota.body'),
  ...['color','strength','effective','retention','coverage','score','contribution'].map(id=>entry('paint.'+id,'glossary.paint.'+id+'.name','glossary.paint.'+id+'.body')),
  entry('referencedContent','glossary.reference.name','glossary.reference.body'),
  entry('solve','studio.solve','glossary.solve.body'),
  entry('sigilPreviews','settings.sigilPreviews','settings.sigilPreviews.help'),
  entry('wikiPreviews','settings.wikiPreviews','settings.wikiPreviews.help'),
  entry('researchUnlock','codex.tab.research','glossary.research.body'),
  ...PAINT_LAWS.map(law=>entry('paint.'+law,'rule.paint.'+law,'rs.coating.law.'+law+'.desc')),
  ...['wheel', 'petals', 'tangent', 'align', 'outlets'].map(law => entry(`amp.${law}`, `rule.amp.${law}`, `rule.amp.${law}.desc`)),
  entry('ampWeight', 'glossary.amp.weight.name', 'glossary.amp.weight.body', 'studio.geometry.structureWeight'),
  entry('ampThroughput', 'glossary.amp.throughput.name', 'glossary.amp.throughput.body', 'studio.geometry.structureThroughput'),
  entry('ampScore', 'glossary.amp.score.name', 'glossary.amp.score.body', 'glossary.amp.score.label'),
  entry('ampStrokeCost', 'glossary.amp.strokeCost.name', 'glossary.amp.strokeCost.body'),
  entry('ampParticipation', 'glossary.amp.participation.name', 'glossary.amp.participation.body'),
  entry('ampBaseThroughput', 'glossary.amp.baseThroughput.name', 'glossary.amp.baseThroughput.body'),
  entry('ampGeometricThroughput', 'glossary.amp.geometricThroughput.name', 'glossary.amp.geometricThroughput.body'),
  entry('ampFollow', 'glossary.amp.follow.name', 'glossary.amp.follow.body'),
  entry('ampChain', 'stat.amp.chain', 'glossary.amp.chain.body'),
  entry('ampEfficiency', 'stat.amp.efficiency', 'glossary.amp.efficiency.body'),
  entry('ampFullDepth', 'stat.amp.fullDepth', 'glossary.amp.fullDepth.body'),
  entry('ampPaintFollow', 'coating.ampFollow', 'glossary.amp.paintFollow.body'),
  ...['instant', 'floor', 'burst', 'cut'].map(id => ({
    id: `curio.${id}`,
    nameKey: `glossary.curio.${id}.name`,
    bodyKey: `glossary.curio.${id}.body`,
    get name() { return t(`glossary.curio.${id}.name`) },
    get aliases() { return [t(`glossary.curio.${id}.name`)] },
    get body() { return t(`glossary.curio.${id}.body`) },
  })),
  entry('sigil', 'node.sigil', 'ui.text.23470af7c8'),
  entry('design', 'bp.palette.design', 'ui.text.83894c919f'),
  entry('designLibrary', 'bp.library', 'glossary.designLibrary.body'),
  entry('blueprint', 'nav.blueprint', 'ui.text.f7da1dce23', 'nav.blueprint.short'),
  entry('studio', 'nav.studio', 'glossary.studio.body'),
  entry('workshop', 'up.title', 'ui.text.b455f6f21d'),
  entry('generator', 'studio.kind.generator', 'ui.text.bc49cae891'),
  entry('amplifier', 'studio.kind.amplifier', 'ui.text.689921f20c'),
  entry('slot', 'stat.slots', 'bp.slots.help'),
  entry('node', 'ui.text.e840cd6f1e', 'ui.text.b228692c1f'),
  entry('condenser', 'node.condenser', 'node.condenser.desc'),
  entry('altar', 'node.altar', 'node.altar.desc'),
  entry('furnace', 'node.fusion', 'node.fusion.desc'),
  entry('flow', 'ui.text.e305fcd73e', 'ui.text.61f5683b52'),
  entry('routing', 'ui.text.0907636c7a', 'ui.text.86d5642cb7'),
  entry('splitter', 'node.splitter', 'node.splitter.desc'),
  entry('merger', 'node.merger', 'node.merger.desc'),
  entry('ward', 'ui.text.5f877afaaa', 'ui.text.153cadf8a2'),
  entry('primitive', 'codex.branch.form', 'ui.text.c45dfed866'),
  entry('core', 'studio.phase.core', 'ui.text.b0d6db26fb'),
  entry('coreOverlap', 'studio.overlap.title', 'studio.overlap.brief'),
  entry('derived', 'ui.text.0a39f70218', 'ui.text.a61550b437', 'ui.text.72313eb6bd'),
  entry('subcore', 'ui.text.303c56ea2d', 'ui.text.0f802534a2'),
  entry('sub', 'prim.sub', 'ui.text.61bf3841bb', '子法阵'),
  entry('rule', 'glossary.rule.name', 'ui.text.a99cf61d77'),
  entry('method', 'codex.tab.techniques', 'ui.text.5bd4497ac1'),
  entry('catalog', 'album.title', 'ui.text.92fe16fa7d'),
  entry('trial', 'codex.tab.trials', 'ui.text.b42e4006b4'),
  entry('weeklyTrial', 'weekly.title', 'wiki.weekly.intro'),
  entry('named', 'codex.named.major', 'ui.text.728a60c03a'),
  entry('curio', 'codex.named.curio', 'ui.text.e06dc498a9'),
  entry('quality', 'studio.sub.qualityTitle', 'ui.text.aa9a897e76', 'ui.text.cacec7b903', 'studio.geometry.quality', 'ui.text.8ee46d4ef1', 'ui.text.215a69ea7e', 'P'),
  entry('curveContribution', 'studio.curve.contribution', 'studio.curve.benchmark', 'studio.curve.share'),
  entry('resonance', 'ui.text.7c4a58ca1b', 'ui.text.0d24aed7f5'),
  entry('resonanceBase', 'ui.text.608a3ab2c0', 'glossary.resonanceBase.body', 'studio.bonuses.resonanceBase'),
  entry('productionBase', 'glossary.productionBase.name', 'glossary.productionBase.body'),
  entry('k', 'ui.text.eb343a170a', 'ui.text.638e3d0b3e', 'stat.k'),
  entry('basefour', 'ui.text.bea940cb87', 'ui.text.c12f9d45b9', 'ui.text.ea8b9bbc4f', 'glossary.elements.primary.name'),
  ...ELEMENTS.map(id => entry(id, `res.${id}`, `res.${id}.desc`)),
  entry('fusion', 'ui.text.302fdbe7a2', 'ui.text.71dc97d730', 'ui.text.e05ec749bb'),
  entry('secondary','ui.text.6f91728b24','glossary.elements.secondary.body'),
  entry('tertiary','glossary.elements.tertiary.name','glossary.elements.tertiary.body'),
  ...['mana', 'insight', 'stardust', 'crown', 'seal'].map(id => entry(id, `res.${id}`, `res.${id}.desc`)),
  entry('reforge', 'reforge.name', 'ui.text.3c8d8cbf7a'),
  entry('ascend', 'ascend.name', 'ui.text.3ec8572192'),
  entry('unity', 'unity.name', 'ui.text.a7264a94ac'),
  entry('star', 'ui.text.6d35d28019', 'ui.text.98bde57944'),
  entry('chart', 'nav.stars', 'ui.text.1640af5dc4'),
  entry('sky', 'ui.text.b1fd1e3525', 'ui.text.38dcec02ad'),
  entry('rewrite', 'up.tab.rewrite', 'ui.text.3fa4b9cf1c'),
  entry('research', 'codex.branch.deepen', 'ui.text.1500792870'),
  entry('precision', 'stat.precision', 'ui.text.79c29db0a5'),
  entry('budget', 'stat.capacity', 'ui.text.eefbe97ce1'),
  entry('load', 'studio.load', 'ui.text.48fda328d9'),
  entry('efficiency', 'studio.efficiency', 'ui.text.2bb88d21db'),
  entry('symmetry', 'ui.text.44b14d7326', 'ui.text.fcfb2c2f17'),
  entry('junction', 'snap.intersection', 'ui.text.5e69ddf78f'),
  entry('inscription', 'ins.button', 'ui.text.e19d228a6e'),
  entry('insring', 'ins.title', 'ui.text.9f0ce9eaa8'),
  entry('insletter', 'ui.text.d7d0b02ae1', 'ui.text.968abb3c4b'),
  entry('insslot', 'stat.ins.slots', 'ui.text.12a678c474'),
  entry('inssystem', 'ui.text.a75a443f53', 'ui.text.18b20d8254'),
  entry('inscap', 'stat.ins.cap', 'ui.text.88815489ee'),
  entry('embedEfficiency', 'ui.text.7867b759df', 'ui.text.f537e6a1f0'),
  entry('embedDepth', 'glossary.subNesting.name', 'ui.text.1f05a2fee2'),
  entry('geometry', 'ui.text.7fb36620ff', 'ui.text.277b7ca500'),
  entry('structure', 'ui.text.98d454a1dd', 'ui.text.a4e402229d'),
  entry('global', 'ui.text.902bf7bc8b', 'ui.text.4e6d2c696f'),
  entry('forge', 'up.tab.forge', 'ui.text.176e0cd94a'),
  entry('ink', 'up.ink', 'ui.text.8c0c27d28e'),
  entry('familiar', 'up.familiars', 'ui.text.1d296714b5'),
  entry('finekeep', 'up.rw.fine', 'ui.text.73d481b8d5'),
  entry('rose', 'prim.rose', 'ui.text.e18e789455'),
  entry('cycloid', 'prim.cycloid', 'ui.text.a0bbc051cb'),
  entry('spiral', 'prim.spiral', 'ui.text.f7889168dc'),
  entry('isotri', 'prim.itri', 'ui.text.72de320d90', 'ui.text.ea9be5f242'),
  entry('ley', 'ley.lines', 'ui.text.67f88ef05f'),
  entry('leychart', 'nav.ley', 'ui.text.32bf3c5bcf'),
  entry('offline', 'ui.text.8744a35847', 'ui.text.ca32544ce6'),
  entry('speedrun', 'speedrun.name', 'ui.text.eed00191b3'),
  entry('circum', 'rule.st.circum', 'ui.text.53507c7be1'),
  entry('incircle', 'rule.st.incircle', 'ui.text.830303e3d6'),
  entry('trangle', 'rule.core.tri', 'ui.text.42a2bf0d73'),
  entry('square', 'rule.core.square', 'ui.text.379e636dbc'),
  entry('hex', 'rule.core.hex', 'ui.text.2f446a0437'),
  entry('pent', 'rule.core.pent', 'ui.text.2166494361'),
  entry('itri', 'rule.core.itri', 'ui.text.bb315bf8c9'),
  entry('embedded', 'rule.core.sub', 'ui.text.4bd0386fe1'),
  entry('lead', 'rule.gl.lead', 'ui.text.5f87b6ed51'),
  entry('echo', 'rule.st.echo', 'ui.text.fb60d05829', 'ui.text.61458c0e3c'),
  entry('spoke', 'rule.core.spokes', 'ui.text.0103278569'),
  entry('interstice', 'rule.core.interstice', 'ui.text.9a56f5cca2'),
  entry('harmony', 'rule.st.harmony', 'ui.text.ead83db38f'),
  entry('triconfluence','rule.dv.triconfluence','rule.dv.triconfluence.desc'),
  entry('confluence', 'rule.dv.confluence', 'ui.text.026a416bfc'),
  entry('chamber', 'rule.st.chamber', 'ui.text.5d61713c62'),
  entry('nest', 'rule.st.nest', 'ui.text.d9c2ecb527'),
  entry('pentad', 'rule.st.pentad', 'ui.text.b300489cae'),
  entry('stream', 'rule.st.stream', 'ui.text.4517eb4d75'),
  entry('concord', 'rule.gl.concord', 'ui.text.3bd1ecdfa9'),
  entry('vesica', 'rule.st.vesica', 'ui.text.49dbea8c30'),
  entry('chain', 'rule.st.chain', 'ui.text.34baa1ea14'),
  entry('starglow', 'rule.st.starglow', 'ui.text.0d63cd8840'),
  entry('rotation', 'rule.gl.rotation', 'ui.text.02522390cc'),
  entry('mirror', 'rule.gl.mirror', 'ui.text.0156468d88'),
  entry('cross', 'rule.gl.junction', 'ui.text.d72b0a2065'),
  entry('anchor', 'rule.ld.anchor', 'ui.text.b8618cbd6e'),
  entry('settle', 'rule.ld.settle', 'ui.text.e63834f4a5'),
  entry('word', 'rule.ins.word', 'ui.text.7c613a41d8'),
  entry('period', 'rule.ins.period', 'ui.text.8eadf72617'),
  entry('palindrome', 'rule.ins.mirror', 'ui.text.0b0c3d3b2f'),
  entry('close', 'rule.ins.close', 'ui.text.f457f24941'),
  entry('petal', 'rule.st.petal', 'ui.text.b2332a90de'),
  entry('width', 'rule.st.width', 'ui.text.6c33d5cad8'),
  entry('lock', 'rule.st.lock', 'ui.text.6bd2891726'),
  entry('growth', 'rule.st.growth', 'ui.text.043c4ba1de'),
  entry('coaxis', 'rule.st.coaxis', 'ui.text.1ea90b06f6'),
  entry('concur', 'rule.st.concur', 'ui.text.36e8ade069'),
  entry('bindu', 'rule.st.bindu', 'ui.text.937efd8dc9'),
  entry('ratio', 'ui.text.a97f36906f', 'ui.text.ae593defc4'),
  entry('throughput', 'studio.amp.T', 'ui.text.c0b2acb38b', 'ui.text.e75779ba03', 'ui.text.e6cc7b522e', 'T', 'ui.text.7c6740a371', 'glossary.amp.fixedThroughput.name'),
  entry('multiplier', 'ui.text.371f725618', 'ui.text.d646ac3a67', 'studio.amp.m', 'm'),
]

export interface GlossaryPart { text: string; entry?: GlossaryEntry }
let aliasLocale: ReturnType<typeof getLocale> | undefined
const buildAliases = () => GLOSSARY.flatMap(e => e.aliases.map(text => ({ text, lower: text.toLowerCase(), word: /^[\p{Script=Latin}\p{Script=Cyrillic}](?:.*[\p{Script=Latin}\p{Script=Cyrillic}])?$/u.test(text), entry: e }))).sort((a, b) => b.text.length - a.text.length)
const wordCharacter = /[\p{Script=Latin}\p{Script=Cyrillic}0-9_]/u
let aliases: ReturnType<typeof buildAliases> = []
let byLabel = new Map<string, GlossaryEntry>()
// Sidebar prose is rendered on the resource ticker. Reuse matches; cap dynamic-value strings in memory.
const cache = new Map<string, GlossaryPart[]>()
function refreshAliases() {
  const locale = getLocale()
  if (locale !== aliasLocale) {
    aliasLocale = locale
    aliases = buildAliases()
    byLabel = new Map(aliases.map(alias => [alias.lower, alias.entry]))
    cache.clear()
  }
}
export function glossaryTermForLabel(text: string): GlossaryEntry | undefined {
  refreshAliases()
  return byLabel.get(text.toLowerCase())
}
/** Left-to-right, longest match. Caller excludes definition titles to keep self references plain. */
export function glossaryParts(text: string, excluded: readonly string[] = []): GlossaryPart[] {
  refreshAliases()
  const key = JSON.stringify([text, excluded])
  const cached = cache.get(key)
  if (cached) return cached
  const parts: GlossaryPart[] = []
  const lower = text.toLowerCase()
  let plain = '', i = 0
  while (i < text.length) {
    const match = aliases.find(a => {
      if (excluded.includes(a.entry.id) || !lower.startsWith(a.lower, i)) return false
      const next = text[i + a.text.length] ?? ''
      if (a.word) return !wordCharacter.test(text[i - 1] ?? '') && !wordCharacter.test(next)
      // Single-character resource names stay plain inside ordinary words such as 熔合、潮流、砂金.
      return a.text.length !== 1 || !/\p{Script=Han}/u.test(next) || /[与和的或]/.test(next)
    })
    if (match) {
      if (plain) { parts.push({ text: plain }); plain = '' }
      parts.push({ text: text.slice(i, i + match.text.length), entry: match.entry }); i += match.text.length
    } else { plain += text[i++]; }
  }
  if (plain) parts.push({ text: plain })
  if (cache.size >= 512) cache.delete(cache.keys().next().value!)
  cache.set(key, parts)
  return parts
}
