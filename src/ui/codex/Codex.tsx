import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { GlossaryText } from '../kit/Tip'
import { MobileSheet } from '../kit/MobileSheet'
import { openSheet } from '../kit/MobileSheet'
import { isMobile } from '../kit/device'
import { openContextMenu } from '../kit/ContextMenu'
import type Decimal from 'break_eternity.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { fmt, fmtMul, tidyNums } from '../../core/math/format'
import type { ResearchDef } from '../../core/economy/types'
import { modValue } from '../../core/stats/stats'
import { Projects } from './Projects'
import { t, useLocale } from '../../i18n'
import { statName } from '../kit/ruleText'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Icon } from '../kit/Icon'
import { Help, Tip } from '../kit/Tip'
import { PanCanvas } from '../kit/PanCanvas'
import { ruleDesc } from '../kit/ruleText'
import { ResGlyph } from '../shell/TopBar'
import { SigilThumb } from '../sigil/render'
import { sfx } from '../audio/sfx'
import { useStudio } from '../studio/studioStore'
import { divisionLabel } from '../../content/drafting'
import { curioRewardSummary, namedBonusText } from '../curio'
import { visibleNamed } from '../../core/sigil/named-visibility'
import type { NamedProgress } from '../../core/sigil/defs'
import { costBalanceRows, togglePin } from '../../core/economy/pin'
import { Calculations } from './Calculations'
import { usePageSearchSource, type SearchSource } from '../kit/PageSearch'
import { codexSearchItems, ruleKnown } from './search'

type Tab = 'research' | 'rules' | 'techniques' | 'named' | 'calculations' | 'trials'
const TABS: ('research' | 'rules' | 'techniques' | 'named')[] = ['research', 'rules', 'techniques', 'named']
const BRANCHES: ResearchDef['branch'][] = ['form', 'system', 'drafting', 'deepen', 'boundary']
type ResearchBranch = 'all' | ResearchDef['branch']

const GX = 64, GY = 22

function Cost({ cost }: { cost: Record<string, number | { toString(): string }> }) {
  const nf = useUI(s => s.settings.numberFormat)
  return (
    <span className="cx-cost">
      {Object.entries(cost).map(([k, v]) => (
        <span key={k} className={`cx-cost-item mono ${game.state.res[k]?.gte(v as number) ? '' : 'short'}`}><ResGlyph id={k} size={13} />{fmt(v as number, nf)}</span>
      ))}
    </span>
  )
}

/** Held / needed / missing, one row per resource. */
function CostTable({ cost }: { cost: Record<string, Decimal | number> }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const rows = costBalanceRows(game, cost)
  return (
    <div className="cx-costs">
      <div className="cx-costs-row head"><span /><span>{t('codex.cost.have')}</span><span>{t('codex.cost.need')}</span><span>{t('codex.cost.gap')}</span></div>
      {rows.map(r => (
        <div key={r.res} className={`cx-costs-row mono ${r.gap.lte(0) ? 'ok' : ''}`}>
          <span className="cx-costs-res"><ResGlyph id={r.res} size={13} />{t(`res.${r.res}`)}</span>
          <span>{fmt(r.have, nf)}</span>
          <span>{fmt(r.need, nf)}</span>
          <span className="gap">{r.gap.lte(0) ? <Icon name="check" size={12} /> : fmt(r.gap, nf)}</span>
        </div>
      ))}
    </div>
  )
}

const levelsOf = (r: ResearchDef) => r.levels ?? 1
/** Research entry that deepens a rule, if any. */
const deepeningOf = (rule: string) => R.research.all().find(r => !r.retired && !r.disabled && r.branch === 'deepen' && r.gateRule === rule)

function Branch({ branch, onPick, picked, fresh, onlyReady, compact }: { branch: ResearchDef['branch']; onPick: (id: string) => void; picked?: string; fresh: Set<string>; onlyReady: boolean; compact: boolean }) {
  useLocale()
  const fontScale = useUI(s => s.settings.fontScale)
  const CW = 188 * fontScale, CH = 86 * fontScale
  const definitions = R.research.all().filter(r => !r.disabled && (!r.visibleAfter || game.researchVisible(r.id)))
  // Geometry is fixed content; affordability, visibility and selection stay live below.
  const layoutKey = JSON.stringify(definitions.filter(r => r.branch === branch && !r.retired).map(r => [r.id, r.col, r.row, r.requires]))
  const { all, cols, rows, positions, links } = useMemo(() => {
    const all = definitions.filter(r => r.branch === branch && !r.retired)
    if (compact) return { all, positions: new Map<string, { x: number; y: number }>(), links: [], cols: 0, rows: 0 }
    const positions = new Map(all.map(r => [r.id, { x: r.col * (CW + GX), y: r.row * (CH + GY) }]))
    const links = all.flatMap(r => r.requires.filter(q => positions.has(q)).map(q => {
      const a = positions.get(q)!, b = positions.get(r.id)!
      const x1 = a.x + CW, y1 = a.y + CH / 2, x2 = b.x, y2 = b.y + CH / 2, mx = (x1 + x2) / 2
      return { key: `${q}-${r.id}`, prerequisite: q, d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` }
    }))
    return { all, positions, links, cols: Math.max(...all.map(r => r.col)) + 1, rows: Math.max(...all.map(r => r.row)) + 1 }
  }, [branch, layoutKey, fontScale, compact])
  const shown = compact ? all.filter(r => game.researchVisible(r.id) &&
    (!onlyReady || r.id === picked || game.researchReady(r.id) && game.researchLevel(r.id) < levelsOf(r)))
    .sort((a, b) => {
      const rank = (r: ResearchDef) => game.researchLevel(r.id) >= levelsOf(r) ? 2 : game.researchReady(r.id) ? 0 : 1
      return rank(a) - rank(b) || a.col - b.col || a.row - b.row
    }) : all
  if (!shown.length) return null
  return (
    <section className="cx-branch" data-branch={branch}>
      <div className="cx-branch-head">
        <span className="eyebrow">{t(`codex.branch.${branch}`)}</span>
        <Help title={t(`codex.branch.${branch}`)}>{t(`codex.branch.${branch}.help`)}</Help>
      </div>
      <div className={compact ? 'cx-research-grid' : 'cx-tree'} style={compact ? undefined : { width: cols * (CW + GX) - GX, height: rows * (CH + GY) - GY }}>
        {!compact && <svg className="cx-links" width={cols * (CW + GX)} height={rows * (CH + GY)}>
          {links.map(link => <path key={link.key} d={link.d} className={game.hasResearch(link.prerequisite) ? 'on' : ''} />)}
        </svg>}
        {shown.map(r => {
          const p = positions.get(r.id)
          const L = game.researchLevel(r.id)
          const max = levelsOf(r)
          const maxed = L >= max
          const visible = game.researchVisible(r.id)
          const ready = game.researchReady(r.id)
          const cost = visible && !maxed ? game.researchCost(r.id) : {}
          const afford = ready && game.canAfford(cost)
          const cls = maxed ? 'done' : !visible ? 'veiled' : ready ? (afford ? 'ready afford' : 'ready') : 'locked'
          const muted = !compact && onlyReady && !(visible && ready && !maxed)
          const pinned = game.state.pin === r.id
          return (
            <button key={r.id} data-guide={`res-${r.id}`} className={`cx-node ${cls} ${L > 0 && !maxed ? 'partial' : ''} ${picked === r.id ? 'picked' : ''} ${muted ? 'muted' : ''} ${pinned ? 'pinned' : ''}`} style={compact ? undefined : { left: p!.x, top: p!.y, width: CW, height: CH }}
              onClick={() => { if (picked === r.id && afford && game.research(r.id)) sfx('research'); else onPick(r.id) }}
              onContextMenu={e => {
                e.preventDefault()
                if (!visible) return
                onPick(r.id)
                const max = r.levels ?? 1
                if (maxed) return
                openContextMenu(e.clientX, e.clientY, [
                  { label: t(max > 1 && L > 0 ? 'codex.deepen' : 'codex.research'), icon: 'deepen', disabled: !afford, onSelect: () => { if (game.research(r.id)) sfx('research') } },
                  { label: t(pinned ? 'codex.unpin' : 'codex.pin'), icon: 'goal', onSelect: () => togglePin(game, r.id) },
                ], t(r.nameKey))
              }}>
              {visible ? (
                <>
                  <div className="cx-node-head">
                    <Icon name={r.icon} size={16} /><span className="serif">{t(r.nameKey)}</span>
                    {max > 1 && <span className="cx-lv mono">{L}/{max}</span>}
                    {maxed && max === 1 && <Icon name="check" size={14} className="cx-check" />}
                    {pinned && <Icon name="goal" size={12} className="cx-pin-mark" />}
                    {L === 0 && fresh.has(`r:${r.id}`) && <i className="new-dot" />}
                  </div>
                  {!maxed && <Cost cost={cost} />}
                  {maxed && <span className="cx-done-label">{t(max > 1 ? 'codex.maxed' : 'codex.researched')}</span>}
                </>
              ) : (
                <div className="cx-veil"><span className="serif">？</span><span className="dim">{t(r.gateRule ? 'codex.veiled.rule' : 'codex.veiled')}</span></div>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function ResearchEntries({ branch, ...props }: { onPick: (id: string) => void; picked?: string; fresh: Set<string>; onlyReady: boolean; compact: boolean; branch: ResearchBranch }) {
  useTicker(4)
  const branches = branch === 'all' ? BRANCHES : [branch]
  const empty = props.compact && !R.research.all().some(r => !r.disabled && !r.retired && branches.includes(r.branch) && game.researchVisible(r.id) &&
    (!props.onlyReady || r.id === props.picked || game.researchReady(r.id) && game.researchLevel(r.id) < levelsOf(r)))
  return <div className={`cx-branches ${props.compact ? 'cx-research-list' : ''}`}>
    {empty && <p className="cx-research-empty dim">{t('codex.research.empty')}</p>}
    {branches.map(b => <Branch key={b} branch={b} {...props} />)}
  </div>
}

function unlockChips(r: ResearchDef) {
  return [
    ...(r.unlocks.prims ?? []).map(p => ({ icon: R.primitives.get(p)?.icon ?? 'sigil', label: t(R.primitives.get(p)?.nameKey ?? p) })),
    ...(r.unlocks.constructs ?? []).map(c => ({ icon: R.constructs.get(c)?.icon ?? 'sigil', label: t(R.constructs.get(c)?.nameKey ?? c) })),
    ...(r.unlocks.rules ?? []).map(c => ({ icon: R.rules.get(c)?.icon ?? 'sigil', label: t(R.rules.get(c)?.nameKey ?? c) })),
    ...R.rules.all().filter(x => x.research === r.id && !(r.unlocks.rules ?? []).includes(x.id)).map(x => ({ icon: x.icon, label: t(x.nameKey) })),
    ...(r.unlocks.nodes ?? []).map(n => ({ icon: R.nodes.get(n)?.icon ?? 'sigil', label: t(R.nodes.get(n)?.nameKey ?? n) })),
    ...(r.unlocks.tools ?? []).map(x => ({ icon: x, label: t(`tool.${x}`) })),
    ...(r.branch === 'drafting' && divisionLabel(r.id) ? [{ icon: 'dial', label: t('codex.snapStep', { v: divisionLabel(r.id) }) }] : []),
  ]
}

function ResearchDetail({ id, onRule }: { id?: string; onRule: (rule: string) => void }) {
  useLocale()
  useTicker(4)
  const nf = useUI(s => s.settings.numberFormat)
  if (!id) return <div className="cx-detail-empty serif">{t('flavor.codex.research')}</div>
  const r = R.research.must(id)
  if (!game.researchVisible(id)) return <div className="cx-detail"><div className="cx-d-title serif">？</div><p className="dim"><GlossaryText>{t(r.gateRule ? 'codex.veiled.rule.help' : 'codex.veiled.help')}</GlossaryText></p></div>
  const L = game.researchLevel(id)
  const max = levelsOf(r)
  const maxed = L >= max
  const ready = game.researchReady(id)
  const cost = game.researchCost(id)
  const afford = ready && game.canAfford(cost)
  const unlocks = unlockChips(r)
  const bulk = (L > 0 || game.state.life.reforges > 0) && max > 1 && ready ? game.researchBulk(id) : undefined
  const rule = r.branch === 'deepen' && r.gateRule ? R.rules.get(r.gateRule) : undefined
  const eff = r.show?.(L)
  return (
    <div className="cx-detail cx-detail-layout">
      <div className="cx-d-content">
        <div className="eyebrow">{t(`codex.branch.${r.branch}`)}</div>
        <div className="cx-d-title serif">{t(r.nameKey)}</div>
        <p className="cx-d-desc"><GlossaryText>{t(r.descKey, r.branch === 'drafting' && divisionLabel(r.id) ? { v: divisionLabel(r.id) } : undefined)}</GlossaryText></p>
        {rule && (
          <button className="cx-rule-ref" onClick={() => onRule(rule.id)}>
            <Icon name={rule.icon} size={14} /><span className="serif">{t(rule.nameKey)}</span><span className="dim">{ruleDesc(rule)}</span>
          </button>
        )}
        {eff && (
          <div className="cx-eff mono">
            <span className="dim">{t('codex.level', { l: L, max })}</span>
            <span className="cx-eff-v">{tidyNums(eff.cur, nf)}</span>
            {!maxed && <><Icon name="chevronRight" size={12} /><span className="cx-eff-v next">{tidyNums(eff.next, nf)}</span></>}
          </div>
        )}
        {/^r\.(course|album)\./.test(id) && <EngineeringRewards research={r} level={L} />}
        {unlocks.length > 0 && (
          <div className="cx-unlocks">
            {unlocks.map((u, i) => <span key={i} className="chip"><Icon name={u.icon} size={12} />{u.label}</span>)}
          </div>
        )}
        {r.flavorKey && <p className="cx-flavor serif">{t(r.flavorKey)}</p>}
        {!maxed && <CostTable cost={cost} />}
        {bulk && bulk.levels > 1 && <div className="cx-req dim">{t('codex.bulk.cost', { n: bulk.levels })} <Cost cost={bulk.cost} /></div>}
        {!maxed && !ready && Object.keys(r.requiresLevels ?? {}).length > 0 && <div className="cx-req dim">{t('ui.text.dea0af501e')}{Object.entries(r.requiresLevels ?? {}).map(([id, level]) => t('ui.text.4b6aec69f0', { p0: t(R.research.must(id).nameKey), p1: level })).join('、')}</div>}
        {!maxed && !ready && r.requires.length > 0 && <div className="cx-req dim">{t('codex.requires', { list: r.requires.map(q => t(R.research.must(q).nameKey)).join('、') })}</div>}
        {!maxed && r.requiresFlag && !game.state.flags[r.requiresFlag] && <div className="cx-req dim">{t(`research.flag.${r.requiresFlag}`)}</div>}
      </div>
      <div className="cx-d-foot">
        {maxed ? <span className="chip gold"><Icon name="check" size={12} />{t(max > 1 ? 'codex.maxed' : 'codex.researched')}</span> : (
          <>
            <button className={`btn sm ${game.state.pin === id ? 'on' : ''}`} onClick={() => { togglePin(game, id); sfx('tap') }}>
              <Icon name="goal" size={13} />{t(game.state.pin === id ? 'codex.unpin' : 'codex.pin')}
            </button>
            {game.hasGrant('automation.queue') && <button className="btn sm" onClick={() => game.enqueueGoal({ kind: 'research', id })}>{t('ui.text.14ecd45d83')}</button>}
            {bulk && bulk.levels > 1 && <button className="btn sm" onClick={() => { if (game.researchN(id, bulk.levels)) sfx('research') }}>{t('codex.bulk', { n: bulk.levels })}</button>}
            <button className="btn primary" data-research={id} disabled={!afford} onClick={() => { if (game.research(id)) sfx('research') }}>{t(max > 1 && L > 0 ? 'codex.deepen' : 'codex.research')}</button>
          </>
        )}
      </div>
    </div>
  )
}

/** A small research grade has an immediate economic reward and a visible next
 * drawing allowance. Keep this within the chosen research, without popups. */
function EngineeringRewards({ research, level }: { research: ResearchDef; level: number }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const mods = (n: number) => research.modsAt?.(n) ?? []
  const maximum = levelsOf(research)
  const economy = [['aether.mul', t('ui.text.8dab33f653')], ['seal.mul', t('ui.text.460701bebe')]] as const
  const allowances = [['capacity', t('ui.text.e9d975526c')], ['junctionCap', t('ui.text.0f95aff1c3')]] as const
  return <div className="cx-req dim">
    {economy.filter(([stat]) => mods(maximum).some(m => m.stat === stat)).map(([stat, label]) => {
      const multiplier = (n: number) => mods(n).find(m => m.stat === stat && m.op === 'mul')
      const current = multiplier(level), next = multiplier(Math.min(maximum, level + 1))
      return <div key={stat}>{label}：{fmtMul(current ? modValue(current) : 1, nf)}{level < maximum && ` → ${fmtMul(next ? modValue(next) : 1, nf)}`}</div>
    })}
    {allowances.map(([stat, label]) => {
      const amount = (n: number) => mods(n).filter(m => m.stat === stat && m.op === 'add').reduce((sum, m) => sum + Number(m.value), 0)
      const current = amount(level)
      const next = Array.from({ length: maximum - level }, (_, i) => level + i + 1).find(n => amount(n) > current)
      return next === undefined ? null : <div key={stat}>{t('ui.text.972d25d089')}{label} +{amount(next) - current}{t('ui.text.51e173868c')}{next - level}{t('ui.text.27e4026a54')}</div>
    })}
  </div>
}

export function RuleCards({ onPick, picked, fresh }: { onPick: (id: string) => void; picked?: string; fresh: Set<string> }) {
  useLocale()
  const phases = ['core', 'structure', 'global', 'load', 'derive', 'inscription'] as const
  return (
    <div className="cx-rules">
      {phases.map(ph => (
        <div key={ph} className="cx-rule-group">
          <div className="eyebrow">{t(`studio.phase.${ph}`)}</div>
          <div className="cx-rule-grid">
            {R.rules.all().filter(r => r.phase === ph && r.id !== 'ld.settle').sort((a, b) => a.order - b.order).map(r => {
              const st = game.state.rules[r.id] ?? 'unknown'
              const known = ruleKnown(game, r.id)
              const deep = deepeningOf(r.id)
              const L = deep ? game.researchLevel(deep.id) : 0
              return (
                <button key={r.id} data-rule={r.id} className={`cx-rule ${st} ${picked === r.id ? 'picked' : ''}`} onClick={() => onPick(r.id)}>
                  <Icon name={known ? r.icon : 'sigil'} size={20} />
                  <span className="serif">{known ? t(r.nameKey) : t('codex.rule.unknown')}</span>
                  <span className={`cx-rule-state ${st}`}>
                    {t(`codex.state.${st}`)}{deep && st === 'mastered' && L > 0 ? ` · ${t('codex.lv', { l: L })}` : ''}
                    {fresh.has(`rule:${r.id}`) && <i className="new-dot" />}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function RuleDetail({ id, onResearch }: { id?: string; onResearch: (id: string) => void }) {
  useLocale()
  useTicker(4)
  if (!id) return <div className="cx-detail-empty serif">{t('flavor.codex.rules')}</div>
  const r = R.rules.must(id)
  const st = game.state.rules[r.id] ?? 'unknown'
  const known = ruleKnown(game, id)
  const research = r.research ? R.research.get(r.research) : undefined
  const deep = deepeningOf(r.id)
  return (
    <div className="cx-detail cx-detail-layout">
      <div className="cx-d-content">
        <div className="eyebrow">{t(`studio.phase.${r.phase}`)}</div>
        <div className="cx-d-title serif">{known ? t(r.nameKey) : t('codex.rule.unknown')}</div>
        <p className="cx-d-desc"><GlossaryText>{known ? ruleDesc(r) : t(r.hintKey ?? `codex.rule.hint.${r.phase}`)}</GlossaryText></p>
        {known && r.flavorKey && <p className="cx-flavor serif">{t(r.flavorKey)}</p>}
      </div>
      <div className="cx-d-foot">
        <span className={`chip ${st === 'mastered' ? 'gold' : ''}`}>{t(`codex.state.${st}`)}</span>
        {st !== 'mastered' && research && game.researchVisible(research.id) && <span className="dim">{t('codex.via', { name: research.nameKey })}</span>}
        {st === 'mastered' && deep && (
          <button className="btn sm" onClick={() => onResearch(deep.id)}>
            <Icon name="deepen" size={13} />{t('codex.toDeepen', { l: game.researchLevel(deep.id), max: levelsOf(deep) })}
          </button>
        )}
      </div>
    </div>
  )
}

function Techniques({ fresh }: { fresh: Set<string> }) {
  useLocale()
  return (
    <div className="cx-techs">
      {[...R.techniques.all()].sort((a, b) => a.order - b.order).map(d => {
        const learned = game.hasTechnique(d.id)
        const open = !learned && (d.requires ?? []).every(q => game.hasTechnique(q))
        const grants = [
          ...(d.grants.constructs ?? []).map(c => ({ icon: R.constructs.get(c)?.icon ?? 'sigil', label: t(R.constructs.get(c)?.nameKey ?? c) })),
          ...(d.grants.tools ?? []).map(x => ({ icon: x, label: t(`tool.${x}`) })),
        ]
        return (
          <div key={d.id} data-search-title={t(d.nameKey)} data-search-text={t(learned ? d.descKey : d.hintKey)} className={`cx-tech panel ${learned ? 'learned' : open ? 'open' : 'locked'}`}>
            <div className="cx-tech-head">
              <Icon name={d.icon} size={20} />
              <span className="serif">{t(d.nameKey)}</span>
              {fresh.has(`tech:${d.id}`) && <i className="new-dot" />}
              <span className="spacer" />
              <span className={`cx-rule-state ${learned ? 'mastered' : ''}`}>{t(learned ? 'codex.tech.learned' : 'codex.tech.open')}</span>
            </div>
            <p className="cx-tech-body"><GlossaryText>{t(learned ? d.descKey : d.hintKey)}</GlossaryText></p>
            <div className="cx-unlocks">
              {grants.map((g, i) => <span key={i} className={`chip ${learned ? 'gold' : ''}`}><Icon name={g.icon} size={12} />{g.label}</span>)}
            </div>
            {!learned && !open && d.requires?.length && (
              <div className="cx-req dim">{t('codex.requires', { list: d.requires.map(q => t(R.techniques.must(q).nameKey)).join('、') })}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Trials() {
  useLocale()
  const resumeStudio = useUI(s => s.resumeStudio)
  return (
    <div className="cx-techs">
      {[...R.trials.all()].filter(x => game.trialOpen(x.id)).sort((a, b) => a.order - b.order).map(d => {
        const rec = game.state.trials[d.id] ?? 0
        return (
          <div key={d.id} data-search-title={t(d.nameKey)} data-search-text={t(d.descKey)} className={`cx-tech panel ${rec > 0 ? 'learned' : 'open'}`}>
            <div className="cx-tech-head">
              <Icon name={d.icon} size={20} />
              <span className="serif">{t(d.nameKey)}</span>
              <span className="spacer" />
              <span className={`cx-rule-state ${rec > 0 ? 'mastered' : ''}`}>{rec > 0 ? `P ${rec >= 100 ? rec.toFixed(0) : rec.toFixed(2)}` : t('trial.none')}</span>
            </div>
            <p className="cx-tech-body"><GlossaryText>{t(d.descKey)}</GlossaryText></p>
            <div className="cx-unlocks">
              <span className={`chip ${rec > 0 ? 'gold' : ''}`}>{statName(d.reward.stat)} {fmtMul(game.trialReward(d.id))}</span>
              <span className="spacer" />
              <button className="btn sm" onClick={() => { useStudio.getState().set({ trial: d.id }); resumeStudio(); sfx('tap') }}>
                <Icon name="trial" size={13} />{t('trial.enter')}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function NamedPurchase({ id, ley = false }: { id: string; ley?: boolean }) {
  useTicker(2)
  const cost = game.namedPurchaseCost(id, ley)
  if (!cost) return null
  const ready = ley ? game.leyNamedReady(id) : game.namedReady(id)
  return <div className="cx-named-purchase">
    <Cost cost={cost} />
    <Tip content={t(ready ? 'codex.named.purchase.help' : 'codex.named.purchase.tools')}>
      <button className="btn sm" disabled={!game.canPurchaseNamed(id, ley)}
        onClick={() => { if (game.purchaseNamed(id, ley)) sfx('research') }}>{t('codex.named.purchase')}</button>
    </Tip>
  </div>
}

function NamedAtlas({ fresh }: { fresh: Set<string> }) {
  useLocale()
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set())
  const flip = (id: string) => setFlipped(old => { const next = new Set(old); next.has(id) ? next.delete(id) : next.add(id); return next })
  const lockText = (progress: NamedProgress) => t('codex.named.dust.help', { progress:
    progress.primitives.filter(id => !game.isUnlocked('prim', id)).map(id => t(R.primitives.must(id).nameKey)).join('、') })
  const major = visibleNamed(game.state.named).filter(n => !n.minor).sort((x, y) => x.difficulty - y.difficulty)
  const curios = [
    ...visibleNamed(game.state.named).filter(n => n.minor).map(n => ({ id: n.id, key: `named:${n.id}`, tier: n.minor!.tier, found: !!game.state.named[n.id], name: n.nameKey, flavor: n.flavorKey, reward: n.minor!.reward, doc: n.sample })),
    ...R.leyNamed.all().filter(n => n.minor).map(n => ({ id: n.id, key: `ley:${n.id}`, tier: n.minor!.tier, found: !!game.state.flags[`ley.${n.id}`], name: n.nameKey, flavor: n.flavorKey!, reward: n.minor!.reward, doc: undefined })),
  ].sort((a, b) => a.tier - b.tier)
  const shown = curios
  return (
    <div className="cx-atlas">
      <div className="cx-atlas-head"><span className="eyebrow">{t('codex.named.major')}</span><Help title={t('codex.named.purchase')}>{t('codex.named.purchase.help')}</Help></div>
      <div className="cx-named">
      {major.map(n => {
        const found = !!game.state.named[n.id]
        const dusty = !found && !game.namedReady(n.id), back = found && flipped.has(n.id)
        const lock = dusty ? lockText(n.progress) : undefined
        const doc = found ? n.sample?.() : undefined
        return (
          <Tip key={n.id} content={lock}><div data-search-title={found ? t(n.nameKey) : undefined} className={`cx-named-card panel ${found ? 'found' : ''} ${dusty ? 'dusty' : ''}`}>
            <div className="cx-named-fig">{found && !back && doc ? <SigilThumb doc={doc} size={150} glow /> : <div className="cx-named-veil serif">？</div>}</div>
            <div className="cx-named-name serif">{dusty ? t('codex.named.dust', { name: t('codex.named.unknown') }) : found ? t(n.nameKey) : t('codex.named.unknown')}{fresh.has(`named:${n.id}`) && <i className="new-dot" />}</div>
            {found && !back ? <div className="cx-named-bonus mono"><GlossaryText>{namedBonusText(n.id)}</GlossaryText></div> : <div className="dim">{'★'.repeat(n.difficulty)}</div>}
            <p className="cx-flavor serif">{dusty ? lock : t(found && !back ? n.flavorKey : `${n.flavorKey}.riddle`)}</p>
            {found && <button className="btn sm ghost" aria-pressed={back} onClick={() => flip(n.id)}>{t(back ? 'codex.named.flip.front' : 'codex.named.flip.riddle')}</button>}
            {!found && <NamedPurchase id={n.id} />}
          </div></Tip>
        )
      })}
      </div>
      <div className="cx-atlas-head"><span className="eyebrow">{t('codex.named.curio')}</span><Help title={t('codex.named.curio')}>{t('codex.named.curio.help')}</Help></div>
      <div className="cx-curios">
        {shown.map(c => {
          const ley = c.key.startsWith('ley:')
          const dusty = !c.found && !(ley ? game.leyNamedReady(c.id) : game.namedReady(c.id)), back = c.found && flipped.has(c.key)
          const lock = dusty ? ley ? t('codex.named.dust.help', { progress: t('rs.ley') }) : lockText(R.named.must(c.id).progress) : undefined
          return <Tip key={c.key} content={lock}><div data-search-title={c.found ? t(c.name) : undefined} className={`cx-curio panel ${c.found ? 'found' : ''} ${dusty ? 'dusty' : ''}`}>
            <div className="cx-curio-fig">{c.found && !back && c.doc ? <SigilThumb doc={c.doc()} size={72} /> : <span className="cx-curio-veil serif">{c.found && !back ? '◇' : '？'}</span>}</div>
            <div className="cx-curio-text">
              <div className="cx-curio-name serif">{dusty ? t('codex.named.dust', { name: t('codex.named.curio.unknown') }) : c.found ? t(c.name) : t('codex.named.curio.unknown')}<span className="mono dim cx-curio-tier">{ROMAN[c.tier - 1]}</span>{fresh.has(c.key) && <i className="new-dot" />}</div>
              {c.found && !back && <div className="cx-curio-reward"><GlossaryText>{curioRewardSummary(c.reward)}</GlossaryText></div>}
              <p className="cx-curio-verse serif">{dusty ? lock : t(c.found && !back ? c.flavor : `${c.flavor}.riddle`)}</p>
              {c.found && <button className="btn sm ghost" aria-pressed={back} onClick={() => flip(c.key)}>{t(back ? 'codex.named.flip.front' : 'codex.named.flip.riddle')}</button>}
              {!c.found && <NamedPurchase id={c.id} ley={ley} />}
            </div>
          </div></Tip>
        })}
      </div>
    </div>
  )
}
const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ']

function ResearchTools({ branch, setBranch, compact, setCompact, onlyReady, setOnlyReady }: {
  branch: ResearchBranch; setBranch: (b: ResearchBranch) => void; compact: boolean; setCompact: (v: boolean) => void; onlyReady: boolean; setOnlyReady: (v: boolean) => void
}) {
  useLocale()
  useTicker(2)
  const visible = R.research.all().filter(r => !r.disabled && !r.retired && game.researchVisible(r.id))
  const branches = BRANCHES.filter(b => visible.some(r => r.branch === b))
  const n = visible.filter(r => (branch === 'all' || r.branch === branch) && game.researchReady(r.id) && game.researchLevel(r.id) < levelsOf(r)).length
  return (
    <div className="cx-tools">
      {(['all', ...branches] as ResearchBranch[]).map(b => <button key={b} className={`cx-jump ${branch === b ? 'on' : ''}`} aria-pressed={branch === b}
        onClick={() => { setBranch(b); sfx('tap') }}>{t(b === 'all' ? 'codex.branch.all' : `codex.branch.${b}`)}</button>)}
      <span className="cx-tools-sep" />
      <button className={`cx-jump filter ${onlyReady ? 'on' : ''}`} aria-pressed={onlyReady} onClick={() => { setOnlyReady(!onlyReady); sfx('tap') }}>
        {t('codex.filter.ready')}<span className="mono cx-jump-n">{n}</span>
      </button>
      <span className="spacer" />
      <button className="cx-jump cx-research-mode" aria-pressed={!compact} onClick={() => { setCompact(!compact); sfx('tap') }}>{t(compact ? 'codex.research.tree' : 'codex.research.list')}</button>
    </div>
  )
}

export function Codex() {
  const panelStyle = usePanelLayout('codex')
  const locale = useLocale()
  const gv = useGameChange()
  const focus = useUI(s => s.codexFocus)
  const passiveFocus = useUI(s => s.codexFocusPassive)
  const [tab, setTab] = useState<Tab>('research')
  const [picked, setPicked] = useState<string | undefined>()
  const pickEntry = (id: string) => { setPicked(id); if (isMobile()) openSheet('codex') }
  const [focusOn, setFocusOn] = useState<{ sel: string; nonce: number; align?: 'center' | 'start' } | undefined>()
  const [onlyReady, setOnlyReady] = useState(true)
  const [branch, setBranch] = useState<ResearchBranch>('all')
  const [compact, setCompact] = useState(true)
  const scroll = useRef<HTMLDivElement>(null)
  const showResearch = (id: string, openDetails = true) => {
    setTab('research'); setBranch(R.research.must(id).branch)
    if (openDetails) pickEntry(id); else setPicked(undefined)
    setFocusOn(f => ({ sel: `[data-guide="res-${id}"]`, nonce: (f?.nonce ?? 0) + 1 }))
  }
  const showRule = (id: string) => { setTab('rules'); pickEntry(id); setFocusOn(f => ({ sel: `[data-rule="${id}"]`, nonce: (f?.nonce ?? 0) + 1 })) }
  const searchSource = useMemo<SearchSource>(() => ({ view: 'codex', scope: `codex.${tab}`, title: t(`codex.tab.${tab}`),
    items: codexSearchItems(game, tab, showResearch, showRule),
  }), [tab, gv, locale])
  usePageSearchSource(searchSource)
  useLayoutEffect(() => { scroll.current?.scrollTo({ top: 0, left: 0 }) }, [tab, branch, compact, onlyReady])
  useEffect(() => {
    if (tab === 'research' && compact && focusOn) scroll.current?.querySelector<HTMLElement>(focusOn.sel)?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [focusOn?.nonce, tab, compact, branch])
  useEffect(() => {
    if (!focus) return
    const rule = R.rules.get(focus)
    if (rule) {
      const deep = deepeningOf(rule.id)
      const rs = rule.research && game.researchVisible(rule.research) && !game.hasResearch(rule.research) ? rule.research
        : deep && game.researchVisible(deep.id) ? deep.id : undefined
      if (rs) showResearch(rs)
      else showRule(focus)
    } else if (R.research.get(focus)) showResearch(focus, !passiveFocus)
    else if (R.techniques.get(focus)) { setTab('techniques'); setPicked(undefined) }
    useUI.setState({ codexFocus: undefined, codexFocusPassive: false })
  }, [focus, passiveFocus])
  // Opening the codex clears the navigation badge. Entries that were new during this
  // visit stay marked until the codex closes; tab dots lead to the tabs holding them.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  const [unvisited, setUnvisited] = useState<Set<Tab>>(() => new Set())
  useEffect(() => {
    const keys = game.codexNews()
    if (!keys.length) return
    const tabs = new Set<Tab>()
    for (const k of TABS) if (game.codexNews(k).length) tabs.add(k)
    setFresh(f => new Set([...f, ...keys]))
    setUnvisited(u => { const n = new Set([...u, ...tabs]); n.delete(tab); return n })
    game.markSeen(keys)
  }, [gv])
  useEffect(() => setUnvisited(u => { if (!u.has(tab)) return u; const n = new Set(u); n.delete(tab); return n }), [tab])
  const side = tab === 'research' || tab === 'rules'
  return (
    <div className="view codex" data-panel-layout="codex" style={panelStyle}>
      <div className="cx-main">
        <div className="cx-tabs">
          {[...TABS, 'calculations' as const, ...(R.trials.all().some(x => game.trialOpen(x.id)) ? ['trials' as Tab] : [])].map(k => (
            <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => { setTab(k); setPicked(undefined); sfx('tap') }}>
              {t(`codex.tab.${k}`)}{k !== tab && unvisited.has(k) && <i className="tb-dot" />}
            </button>
          ))}
          <span className="spacer" />
          <Help title={t('codex.title')}>{t(`codex.help.${tab}`)}</Help>
        </div>
        {tab === 'research' && <ResearchTools branch={branch} setBranch={setBranch} compact={compact} setCompact={setCompact} onlyReady={onlyReady} setOnlyReady={setOnlyReady} />}
        {tab === 'calculations' || tab === 'research' && compact ? <div ref={scroll} className="cx-body cx-scroll">
          {tab === 'calculations' ? <Calculations /> : <>
            <Projects onPick={showResearch} />
            <ResearchEntries onPick={pickEntry} picked={picked} fresh={fresh} onlyReady={onlyReady} compact branch={branch} />
          </>}
        </div> : <PanCanvas className="cx-body" fill={tab !== 'research'} resetKey={`${tab}:${branch}`} focus={focusOn}>
          {tab === 'research' && <><Projects onPick={showResearch} /><ResearchEntries onPick={pickEntry} picked={picked} fresh={fresh} onlyReady={onlyReady} compact={false} branch={branch} /></>}
          {tab === 'rules' && <RuleCards onPick={pickEntry} picked={picked} fresh={fresh} />}
          {tab === 'techniques' && <Techniques fresh={fresh} />}
          {tab === 'named' && <NamedAtlas fresh={fresh} />}
          {tab === 'trials' && <Trials />}
        </PanCanvas>}
      </div>
      {side && (
        <SidePanel id="codex.right" title={t('codex.detail')}><MobileSheet id="codex" peek={<span className="m-peek"><span className="m-peek-title">{t('codex.detail')}</span></span>}><aside className="cx-side panel">
          {tab === 'research' ? <ResearchDetail id={picked} onRule={showRule} /> : <RuleDetail id={picked} onResearch={showResearch} />}
        </aside></MobileSheet></SidePanel>
      )}
    </div>
  )
}
