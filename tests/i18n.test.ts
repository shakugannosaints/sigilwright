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

// Keep instructions direct while allowing precise conditions, limits and error messages.
const NEGATIVE = /(?:^|[。！？；，\s])(?:请勿|请?别(?!名)|禁止|不要)|不是[^。；]*而是/

describe('i18n', () => {
  const need = requiredKeys()
  it('covers every key used by content and UI', () => {
    const missing = [...need].filter(k => !(k in dict)).sort()
    expect(missing).toEqual([])
  })
  it('keeps instructions direct outside flavour text and announcements', () => {
    const bad = Object.entries(dict).filter(([k, v]) =>
      !k.startsWith('ui.text.') && !k.startsWith('flavor.') && !k.endsWith('.riddle') && NEGATIVE.test(v))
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
