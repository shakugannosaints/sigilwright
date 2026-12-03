import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import zh from '../src/i18n/zh-CN.json'
import { PANEL_DEFAULTS } from '../src/ui/kit/panelLayout'

const dict = zh as Record<string, string>

/** Namespaces whose quoted strings in UI source are i18n keys. */
const NS = ['dimension','world','ui', 'studio', 'spatial', 'bp', 'codex', 'settings', 'share', 'toast', 'reforge', 'stars', 'title', 'up', 'offline', 'stats', 'common', 'nav', 'game', 'flavor', 'snap', 'cmd', 'param', 'tool', 'res', 'prim', 'rule', 'construct', 'node', 'star', 'named', 'fam', 'stat', 'rs', 'speedrun', 'glossary', 'search']

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(f)) out.push(p)
  }
  return out
}

function requiredKeys(): Set<string> {
  const keys = new Set<string>()
  const add = (k?: string) => { if (k) keys.add(k) }
  const groups = [R.primitives, R.constructs, R.rules, R.named, R.leyNamed, R.resources, R.stats, R.upgrades, R.research, R.stars, R.familiars, R.nodes, R.prestige, R.commands, R.techniques, R.trials, R.wardTiers] as const
  for (const g of groups) {
    for (const d of (g as unknown as { all(): Record<string, unknown>[] }).all()) {
      for (const f of ['nameKey', 'descKey', 'flavorKey', 'bonusKey', 'hintKey']) add(d[f] as string | undefined)
    }
  }
  for (const r of R.resources.all()) { add(`res.${r.id}`); add(`res.${r.id}.desc`) }
  for (const p of R.primitives.all()) for (const s of p.params) add(`param.${s.key}`)
  for (const n of [...R.named.all(), ...R.leyNamed.all()]) if (n.flavorKey) add(`${n.flavorKey}.riddle`)
  for (const r of R.research.all()) for (const x of r.unlocks.tools ?? []) add(`tool.${x}`)
  const expand: [string, string[]][] = [
    ['studio.phase.', ['core', 'structure', 'global', 'load', 'named']],
    ['studio.reason.', ['precision', 'outside', 'guide', 'merged']],
    ['codex.tab.', ['research', 'rules', 'techniques', 'named']],
    ['codex.help.', ['research', 'rules', 'techniques', 'named']],
    ['codex.branch.', ['form', 'system', 'drafting', 'deepen', 'boundary', 'form.help', 'system.help', 'drafting.help', 'deepen.help', 'boundary.help']],
    ['codex.state.', ['unknown', 'aware', 'mastered']],
    ['codex.rule.hint.', ['core', 'structure', 'global', 'load']],
    ['settings.tab.', ['general', 'visuals', 'play', 'controls', 'save', 'stats', 'about', 'speedrun']],
    ['snap.', ['center', 'vertex', 'mid', 'intersection', 'tangent', 'equal', 'curve', 'polar']],
    ['toast.unlock.', ['altar', 'altar.body']],
  ]
  for (const [pre, xs] of expand) for (const x of xs) keys.add(pre + x)
  const re = /['"`]([a-z][a-zA-Z]*(?:\.[a-zA-Z0-9]+)+)['"`]/g
  for (const f of walk('src/ui')) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(re)) {
      const k = m[1]
      if (!NS.includes(k.split('.')[0])) continue
      if (/\.(mp3|woff2|css|png|svg|ts|tsx)$/.test(k)) continue
      if(['dimension.ending','dimension.exampleFolder','dimension.migrated','dimension.notice','dimension.arrivalPending'].includes(k))continue // Persisted flags are not UI labels.
      if (k in PANEL_DEFAULTS) continue // Layout identities are not translation keys.
      if (k.startsWith('tool.prim.') && R.primitives.has(k.slice('tool.prim.'.length))) continue // Persisted tool unlock flags.
      if (k.startsWith('rule.') && R.rules.get(k.slice(5))) continue
      keys.add(k)
    }
  }
  return keys
}

// Prefer positive capability prose; status messages and technical limits need precise causes.
const NEGATIVE = /不能|无法|不会|不可|不得|没有|未解锁|不足|禁止|无效|不再|不支持|失败|错误|(?<!分|识)别(?!名)|勿|非法|不允许|尚未|未能|不作为[^。；]*前置|不是[^。；]*前置|不改变几何判据/

describe('i18n', () => {
  const need = requiredKeys()
  it('covers every key used by content and UI', () => {
    const missing = [...need].filter(k => !(k in dict)).sort()
    expect(missing).toEqual([])
  })
  it('states capabilities positively outside flavour text', () => {
    const narrative = new Set(['ink.entry.body','dimension.intro.body','dimension.ending.body','dimension.ending.keep']) // The ink introduction is narrative flavour.
    // Reward glossary definitions must state skipped payouts and locked tools precisely.
    const rewardDefinitions = new Set(['codex.state.locked', 'codex.named.purchase.tools', ...['instant', 'floor', 'burst', 'cut'].map(id => `glossary.curio.${id}.body`)])
    // Action failures, discovery receipts and legacy-import warnings need their actual cause.
    // ui.text preserves pre-existing UI literals and archived announcements verbatim.
    const operational = new Set(['named.collection.locked', 'named.collection.reward', 'research.discovery.status', 'studio.solve.help', 'studio.solve.dependencies', 'studio.solve.saved', 'studio.solve.unresolved', 'album.snapshot.failed', 'save.status.error', 'save.status.blocked', 'save.status.pending', 'save.backup.partial', 'save.damaged.cause', 'save.unavailable', 'save.unavailable.help', 'studio.delta.help', 'studio.sub.inactive', 'studio.sub.mergedHelp', 'studio.sub.structureLocked', 'studio.sub.stop.unresolved', 'studio.sub.stop.no-output', 'studio.sub.help', 'stars.needCurrency', 'bp.folder.empty', 'share.error.invalid', 'share.copy.failed', 'share.legacy.sub', 'settings.slots.storage', 'settings.import.file.bad', 'performance.warning.body', 'performance.warning.suppress'])
    for(const key of ['world.empty','world.error','world.plans.help','world.package.invalid','world.routeManual','world.slots','world.imported','world.plan.preview'])operational.add(key)
    operational.add('cmd.msg.loopFailed')
    operational.add('settings.deviceWriteFailed') // Settings applied for this session, but persistence failed.
    operational.add('studio.cmd.pasteFailed') // Clipboard denial needs a precise manual-paste fallback.
    for(const key of ['save.compatibility.intro','save.compatibility.failed','save.compatibility.archive.help'])operational.add(key)
    operational.add('save.recovery.clear.waiting') // Pending destructive work needs an explicit protective warning.
    // These mechanics explain precise eligibility and coverage boundaries.
    for(const key of ['rule.paint.symmetry.desc','rs.coating.law.symmetry.desc','wiki.coating.quota.0','wiki.coating.law.symmetry.0','wiki.coating.law.symmetry.2',
      'wiki.example.paint-symmetry','wiki.painting.regions.0','wiki.coating.law.fusionRegion.0','wiki.example.paint-fusionRegion','wiki.coating.structure.1',
      'wiki.coating.structure.scope','wiki.example.paint-fusion-band','save.unsupported3d'])operational.add(key)
    // Existing recovery/sharing statuses describe actual failure paths and protective actions.
    for(const key of ['save.recovery.intro','save.recovery.keep','save.recovery.report','save.recovery.downloadFailed','save.recovery.manual','save.recovery.saveWarning','save.recovery.copy','save.damaged.help','settings.slots.unreadable','bp.replace.unavailable','ley.share.invalid','ley.share.downloadFailed'])operational.add(key)
    // Deletion consequences and missing references are operational states.
    for(const key of ['bp.delete.body','bp.delete.dependencies.help','studio.delete.body','studio.sub.missing.help','studio.sub.missing.summary'])operational.add(key)
    operational.add('processing.limit')
    operational.add('game.prepare.failed') // A real Worker failure status includes the retry action.
    for (const key of ['recommend.empty', 'recommend.error', 'recommend.unsupported', 'recommend.copyError']) operational.add(key)
    operational.add('processing.warning.empty')
    operational.add('save.restore.invalid') // File-read failures must state the actual cause and supported backup types.
    for(const key of Object.keys(dict))if(key.startsWith('spatial.issue.'))operational.add(key)
    for(const key of ['spatial.command.invalid','spatial.webglError','spatial.incomplete','studio.save.invalid'])operational.add(key)
    for(const key of Object.keys(dict))if(key.startsWith('coating.reason.')||key.startsWith('paint.'))operational.add(key)
    for(const key of ['coating.unfinished','coating.unmastered','coating.unresolved'])operational.add(key)
    // These definitions explain material conservation, geometry scope and local colour matching.
    const technicalLimits = new Set(['wiki.dimension.previews.0','spatial.permission','processing.relation.opposition', 'wiki.ink-processing.network.0', 'wiki.ink-processing.coating.1', 'wiki.ink-processing.settlement.2', 'wiki.ink-processing.trials.0'])
    const bad = Object.entries(dict).filter(([k, v]) => !narrative.has(k) && !operational.has(k) && !rewardDefinitions.has(k) && !technicalLimits.has(k) && k !== 'save.prepare.failed' && !k.startsWith('ui.text.') && !k.startsWith('named.curio.receipt.') && !k.startsWith('flavor.') && !k.endsWith('.riddle') && NEGATIVE.test(v)).map(([k, v]) => `${k}: ${v}`)
    expect(bad).toEqual([])
  })
  it('distinguishes negative instructions from identification and aliases', () => {
    for (const text of ['几何识别', '分别计算', '命令 / 别名']) expect(NEGATIVE.test(text)).toBe(false)
    for (const text of ['别重复执行', '请别重复执行']) expect(NEGATIVE.test(text)).toBe(true)
  })
  it('keeps placeholders balanced', () => {
    const bad = Object.entries(dict).filter(([, v]) => (v.match(/\{/g)?.length ?? 0) !== (v.match(/\}/g)?.length ?? 0))
    expect(bad).toEqual([])
  })
})
