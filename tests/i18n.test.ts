import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { INFINITY_RESEARCH } from '../src/core/infinity/progression'
import { THRESHOLD_RESEARCH } from '../src/core/infinity/threshold'
import zh from '../src/i18n/zh-CN.json'

const dict = zh as Record<string, string>

/** Namespaces whose quoted strings in UI source are i18n keys. */
const NS = ['studio', 'bp', 'codex', 'settings', 'share', 'toast', 'reforge', 'stars', 'title', 'up', 'offline', 'stats', 'common', 'nav', 'game', 'flavor', 'snap', 'cmd', 'param', 'tool', 'res', 'prim', 'rule', 'construct', 'node', 'star', 'named', 'fam', 'stat', 'rs', 'speedrun', 'glossary']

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
  for (const r of THRESHOLD_RESEARCH) {
    keys.add(`infinity.threshold.study.${r.id}`)
    keys.add(`infinity.threshold.desc.${r.id}`)
  }
  for (const stop of ['precision', 'depth', 'terminal', 'geometry', 'branch', 'endless']) keys.add(`infinity.threshold.stop.${stop}`)
  for (const gate of ['foundation', 'cycle', 'retained']) keys.add(`infinity.threshold.check.${gate}`)
  for (let i = 0; i < 4; i++) keys.add(`infinity.threshold.rite.title${i}`)
  for (const r of INFINITY_RESEARCH) {
    keys.add(`infinity.study.${r.id}`)
    keys.add(`infinity.desc.${r.id}`)
    keys.add(`infinity.condition.${r.condition}`)
    if (!['compensation', 'outlets'].includes(r.id)) keys.add(`infinity.hint.${r.id}`)
  }
  const add = (k?: string) => { if (k) keys.add(k) }
  const groups = [R.primitives, R.constructs, R.rules, R.named, R.resources, R.stats, R.upgrades, R.research, R.stars, R.familiars, R.nodes, R.prestige, R.commands, R.techniques, R.trials, R.wardTiers] as const
  for (const g of groups) {
    for (const d of (g as unknown as { all(): Record<string, unknown>[] }).all()) {
      for (const f of ['nameKey', 'descKey', 'flavorKey', 'bonusKey', 'hintKey']) add(d[f] as string | undefined)
    }
  }
  for (const r of R.resources.all()) { add(`res.${r.id}`); add(`res.${r.id}.desc`) }
  for (const p of R.primitives.all()) for (const s of p.params) add(`param.${s.key}`)
  for (const n of R.named.all()) add(`${n.flavorKey}.riddle`)
  for (const r of R.research.all()) for (const x of r.unlocks.tools ?? []) add(`tool.${x}`)
  const expand: [string, string[]][] = [
    ['studio.phase.', ['core', 'structure', 'global', 'load', 'named']],
    ['studio.reason.', ['precision', 'outside', 'guide', 'merged']],
    ['codex.tab.', ['research', 'rules', 'techniques', 'named']],
    ['codex.help.', ['research', 'rules', 'techniques', 'named']],
    ['codex.branch.', ['form', 'system', 'drafting', 'deepen', 'form.help', 'system.help', 'drafting.help', 'deepen.help']],
    ['codex.state.', ['unknown', 'aware', 'mastered']],
    ['codex.rule.hint.', ['core', 'structure', 'global', 'load']],
    ['settings.tab.', ['general', 'save', 'stats']],
    ['snap.', ['center', 'vertex', 'mid', 'intersection', 'tangent', 'equal', 'curve', 'polar']],
    ['toast.unlock.', ['altar', 'altar.body']],
  ]
  for (const [pre, xs] of expand) for (const x of xs) keys.add(pre + x)
  const re = /['"`]([a-z][a-zA-Z]*(?:\.[a-zA-Z0-9]+)+)['"`]/g
  for (const f of walk('src/ui')) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(re)) {
      const k = m[1]
      if (!NS.includes(k.split('.')[0]) && !k.startsWith('infinity.')) continue
      if (/\.(mp3|woff2|css|png|svg|ts|tsx)$/.test(k)) continue
      if (k.startsWith('rule.') && R.rules.get(k.slice(5))) continue
      keys.add(k)
    }
  }
  return keys
}

// Negative constructions are reserved for flavour text (韵笔).
const NEGATIVE = /不能|无法|不会|不可|不得|没有|未解锁|不足|禁止|无效|不再|不支持|失败|错误|别|勿|非法|不允许|尚未|未能/

describe('i18n', () => {
  const need = requiredKeys()
  it('covers every key used by content and UI', () => {
    const missing = [...need].filter(k => !(k in dict)).sort()
    if (missing.length) writeFileSync('/tmp/i18n-missing.txt', missing.join('\n'))
    expect(missing).toEqual([])
  })
  it('states capabilities positively outside flavour text', () => {
    // Action failures and legacy-import warnings need their actual cause.
    const operational = new Set(['stars.needCurrency', 'bp.folder.empty', 'share.error.invalid', 'share.copy.failed', 'share.legacy.sub', 'settings.slots.storage', 'settings.import.file.bad', 'performance.warning.body', 'performance.warning.suppress'])
    const bad = Object.entries(dict).filter(([k, v]) => !operational.has(k) && !k.startsWith('flavor.') && !k.endsWith('.riddle') && NEGATIVE.test(v)).map(([k, v]) => `${k}: ${v}`)
    expect(bad).toEqual([])
  })
  it('keeps placeholders balanced', () => {
    const bad = Object.entries(dict).filter(([, v]) => (v.match(/\{/g)?.length ?? 0) !== (v.match(/\}/g)?.length ?? 0))
    expect(bad).toEqual([])
  })
})
