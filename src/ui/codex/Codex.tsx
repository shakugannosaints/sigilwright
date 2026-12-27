import { paintLawStar } from '../../core/paint/stars'
import type { PaintLaw } from '../../core/paint/types'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'
import { PaintRefinement } from '../studio/PaintRefinement'
import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { GlossaryText } from '../kit/Tip'
import { MobileSheet, openSheet, useSheets } from '../kit/MobileSheet'
import { isMobile, useDevice } from '../kit/device'
import { openContextMenu } from '../kit/ContextMenu'
import type Decimal from 'break_eternity.js'
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { fmt, fmtMul, fmtQuality, tidyNums } from '../../core/math/format'
import type { ResearchDef } from '../../core/economy/types'
import { modValue } from '../../core/stats/stats'
import { Projects } from './Projects'
import { listSeparator, t, useLocale } from '../../i18n'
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
import { usePageSearchSource, type SearchSource } from '../kit/PageSearch'
import { codexSearchItems, ruleKnown, ruleStateKey } from './search'
import { researchLayout, unifiedResearchNodes } from './researchLayout'
import { researchExplanationAvailable, ruleHintAvailable, ruleRevealed } from '../kit/contentVisibility'
import { researchApplicationChecklist, researchDescription } from '../kit/researchRequirements'
import { openWiki, referenceTargetForResearch, referenceTargetForRule, referenceTargetForNamed } from './wikiReference'

type Tab = 'research' | 'rules' | 'techniques' | 'named' | 'trials'
const TABS: ('research' | 'rules' | 'techniques' | 'named')[] = ['research', 'rules', 'techniques', 'named']
const BRANCHES: ResearchDef['branch'][] = ['form', 'system', 'drafting', 'deepen', 'boundary']
function Cost({ cost, compact = false }: { cost: Record<string, Decimal | number>; compact?: boolean }) {
  const nf = useUI(s => s.settings.numberFormat)
  return (
    <span className="cx-cost">
      {Object.entries(cost).map(([k, v]) => (
        <span key={k} className={`cx-cost-item mono ${game.state.res[k]?.gte(v) ? '' : 'short'}`} title={compact ? t('res.' + k) : undefined}>
          <ResGlyph id={k} size={13} />{!compact && R.resources.get(k)?.resetOn === 'never' && <span>{t('res.' + k)}</span>}{fmt(v, nf)}
        </span>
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
      <table>
        <caption>{t('codex.cost.title')}</caption>
        <thead><tr>{['resource', 'have', 'need', 'gap'].map(key => <th scope="col" key={key}>{t(`codex.cost.${key}`)}</th>)}</tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.res} className={`cx-costs-row mono ${r.gap.lte(0) ? 'ok' : ''}`}>
            <th scope="row"><span className="cx-costs-res"><span aria-hidden="true"><ResGlyph id={r.res} size={13} /></span>{t(`res.${r.res}`)}</span></th>
            <td>{fmt(r.have, nf)}</td><td>{fmt(r.need, nf)}</td>
            <td className="gap">{r.gap.lte(0) && <Icon name="check" size={12} />}{fmt(r.gap, nf)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

const levelsOf = (r: ResearchDef) => r.levels ?? 1

/** A single explicit purchase, shared by the selected card and the phone's resting bar. */
function ResearchAction({ research }: { research: ResearchDef }) {
  useLocale()
  useTicker(4)
  const { id } = research
  if (game.researchMaxed(id) || !game.researchVisible(id) && !game.researchDiscovered(id)) return null
  const ready = game.researchReady(id)
  const missing = ready ? costBalanceRows(game, game.researchCost(id)).find(row => row.gap.gt(0)) : undefined
  const label = !ready ? t('codex.quick.locked') : missing ? t('codex.quick.need', { resource: t(R.resources.must(missing.res).nameKey) })
    : t(game.researchLevel(id) > 0 ? 'codex.quick.deepen' : 'codex.research')
  const disabled = !ready || !!missing
  return <button type="button" className={`btn sm cx-quick-research ${disabled ? '' : 'primary'}`} data-quick-research={id}
    aria-label={t('codex.quick.action', { name: t(research.nameKey), action: label })} disabled={disabled}
    onClick={() => { if (game.research(id)) sfx('research') }}>{label}</button>
}
const successorsOf = (id?: string) => id ? R.research.all().filter(r => !r.retired && !r.disabled && r.requires.includes(id) && (!r.visibleAfter || game.researchVisible(r.id) || game.researchDiscovered(r.id))) : []
/** Research entry that deepens a rule, if any. */
const unlockResearchOf = (rule: string) => R.research.all().find(r => !r.retired && !r.disabled && r.branch !== 'deepen' && ((r.unlocks.rules ?? []).includes(rule) || R.rules.get(rule)?.research === r.id))
const deepeningOf = (rule: string) => R.research.all().find(r => !r.retired && !r.disabled && r.branch === 'deepen' && r.gateRule === rule)

function ResearchArrival({ link }: { link: ReturnType<typeof researchLayout>['links'][number] }) {
  const [visible, setVisible] = useState(() => {
    const { skin, reduceMotion } = useUI.getState().settings
    return skin === 'default' && !reduceMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  return visible && <path className="cx-link-arrival" d={link.d} pathLength={1}
    data-prerequisite={link.prerequisite} data-dependent={link.dependent} onAnimationEnd={() => setVisible(false)} />
}

function Branch({ branch, onPick, picked, selection, fresh, onlyReady, focused, related, onFocus }: { branch: ResearchDef['branch']; onPick: (id: string) => void; picked?: string; selection?: string; fresh: Set<string>; onlyReady: boolean; focused?: string; related: ReadonlySet<string>; onFocus: (id?: string) => void }) {
  useLocale()
  const markerId = useId()
  const fontScale = useUI(s => s.settings.fontScale)
  const mobile = useDevice(s => s.mobile)
  // Ink studies have separate normal-currency and pigment bills. Leave room
  // for all payment rows, including wrapped English names at large font sizes.
  const CW = 188 * fontScale, CH = (branch === 'ink' ? 112 : 86) * fontScale
  const all = unifiedResearchNodes(R.research.all().filter(r => r.branch === branch && !r.disabled && !r.retired))
    .filter(r => !r.visibleAfter || game.researchVisible(r.id) || game.researchDiscovered(r.id))
  // Geometry is fixed content; affordability, visibility and selection stay live below.
  const layoutKey = JSON.stringify(all.map(r => [r.id, r.col, r.row, r.requires]))
  const { width, height, positions, links } = useMemo(() => researchLayout(all, { w: CW, h: CH, scale: fontScale }), [branch, layoutKey, fontScale])
  const relatedLink = (link: (typeof links)[number]) => link.dependent === focused || link.prerequisite === focused
  if (!all.length) return null
  return (
    <section className="cx-branch" data-branch={branch}>
      <div className="cx-branch-head">
        <span className="eyebrow">{t(`codex.branch.${branch}`)}</span>
        <Help title={t(`codex.branch.${branch}`)}>{t(`codex.branch.${branch}.help`)}</Help>
      </div>
      <div className="cx-tree" style={{ width, height }}>
        <svg className={`cx-links ${focused ? 'focusing' : ''}`} width={width} height={height} aria-hidden="true">
          <defs>{(['normal', 'on', 'related'] as const).map(tone => <marker key={tone} id={`${markerId}-${tone}`} viewBox="0 0 7 7" refX={7} refY={3.5} markerWidth={7 * fontScale} markerHeight={7 * fontScale} markerUnits="userSpaceOnUse" orient="auto">
            <path className="cx-link-arrow" d="M0,0 L7,3.5 L0,7 Z" style={{ fill: tone === 'related' ? 'var(--ley)' : tone === 'on' ? 'var(--gold-a3)' : 'var(--line-2)' }} />
          </marker>)}</defs>
          {[...links].sort((a, b) => Number(relatedLink(a)) - Number(relatedLink(b))).map(link => {
            const tone = relatedLink(link) ? 'related' : game.hasResearch(link.prerequisite) ? 'on' : 'normal'
            return <g key={link.key} className={`cx-link ${tone}`} data-prerequisite={link.prerequisite} data-dependent={link.dependent}>
              <path className="cx-link-mask" d={link.d} />
              <path className="cx-link-stroke" d={link.d} markerEnd={`url(#${markerId}-${tone})`} />
            </g>
          })}
          {/* Hover reorders the resting links. Keep an in-flight selection on its own layer. */}
          {selection && links.filter(link => link.dependent === selection).map(link => <ResearchArrival key={link.key} link={link} />)}
        </svg>
        {all.map(r => {
          const p = positions.get(r.id)!
          const L = game.researchLevel(r.id)
          const max = levelsOf(r)
          const maxed = L >= max
          const visible = game.researchVisible(r.id)
          const discovered = game.researchDiscovered(r.id)
          const discounted = game.researchDiscount(r.id) < 1
          const known = visible || discovered
          const ready = game.researchReady(r.id)
          const cost = known && !maxed ? game.researchCost(r.id) : {}
          const afford = ready && game.canAfford(cost)
          const cls = maxed ? 'done' : !known ? 'veiled' : ready ? (afford ? 'ready afford' : 'ready') : discovered ? 'discovered locked' : 'locked'
          const connected = related.has(r.id)
          const muted = onlyReady && r.id !== focused && r.id !== picked && !connected && !(visible && ready && !maxed)
          const pinned = game.state.pin === r.id
          const quick = !mobile && picked === r.id && known && !maxed
          const price = known && !maxed && (discounted ? <span className="cx-discovery-badge">{t('codex.discovery.badge')}</span> : <Cost cost={cost} compact={quick} />)
          return (
            <Fragment key={r.id}>
              <button data-guide={`res-${r.id}`} className={`cx-node ${cls} ${L > 0 && !maxed ? 'partial' : ''} ${picked === r.id ? 'picked' : ''} ${connected ? 'related' : ''} ${muted ? 'muted' : ''} ${pinned ? 'pinned' : ''}`} style={{ left: p.x, top: p.y, width: CW, height: CH }} aria-pressed={picked === r.id}
                onMouseEnter={() => onFocus(r.id)} onMouseLeave={() => onFocus()} onFocus={() => onFocus(r.id)} onBlur={() => onFocus()}
                onClick={() => onPick(r.id)}
                onContextMenu={e => {
                  e.preventDefault()
                  if (!known) return
                  onPick(r.id)
                  const max = r.levels ?? 1
                  if (maxed) return
                  openContextMenu(e.clientX, e.clientY, [
                    { label: t(max > 1 && L > 0 ? 'codex.deepen' : 'codex.research'), icon: 'deepen', disabled: !afford, onSelect: () => { if (game.research(r.id)) sfx('research') } },
                    { label: t(pinned ? 'codex.unpin' : 'codex.pin'), icon: 'goal', onSelect: () => togglePin(game, r.id) },
                  ], t(r.nameKey))
                }}>
                {known ? (
                  <>
                    <div className="cx-node-head">
                      <Icon name={r.icon} size={16} /><span className="serif" title={t(r.nameKey)}>{t(r.nameKey)}</span>
                      {max > 1 && <span className="cx-lv mono">{L}/{max}</span>}
                      {maxed && max === 1 && <Icon name="check" size={14} className="cx-check" />}
                      {pinned && <Icon name="goal" size={12} className="cx-pin-mark" />}
                      {L === 0 && fresh.has(`r:${r.id}`) && <i className="new-dot" />}
                    </div>
                    {!quick && price}
                    {maxed && <span className="cx-done-label">{t(max > 1 ? 'codex.maxed' : 'codex.researched')}</span>}
                  </>
                ) : (
                  <div className="cx-veil"><span className="serif">？</span><span className="dim">{t(r.gateRule ? 'codex.veiled.rule' : 'codex.veiled')}</span></div>
                )}
              </button>
              {quick && <div className="cx-node-footer" style={{ left: p.x, top: p.y + CH, width: CW }}>
                {price}<ResearchAction research={r} />
              </div>}
            </Fragment>
          )
        })}
      </div>
    </section>
  )
}

export function ResearchTree(props: { onPick: (id: string) => void; picked?: string; selection?: string; fresh: Set<string>; onlyReady: boolean }) {
  useTicker(4)
  const [hovered, setHovered] = useState<string>()
  const focused = hovered ?? props.picked
  const related = new Set([...(R.research.get(focused ?? '')?.requires ?? []), ...successorsOf(focused).map(r => r.id)])
  return <div className="cx-branches">{BRANCHES.map(b => <Branch key={b} branch={b} {...props} focused={focused} related={related} onFocus={setHovered} />)}</div>
}

function unlockChips(r: ResearchDef) {
  return [
    ...(r.unlocks.prims ?? []).map(p => ({ icon: R.primitives.get(p)?.icon ?? 'sigil', label: t(R.primitives.get(p)?.nameKey ?? p) })),
    ...(r.unlocks.constructs ?? []).map(c => ({ icon: R.constructs.get(c)?.icon ?? 'sigil', label: t(R.constructs.get(c)?.nameKey ?? c) })),
    ...(r.unlocks.rules ?? []).map(c => ({ icon: R.rules.get(c)?.icon ?? 'sigil', label: t(R.rules.get(c)?.nameKey ?? c) })),
    ...R.rules.all().filter(x => x.research === r.id && !(r.unlocks.rules ?? []).includes(x.id)).map(x => ({ icon: x.icon, label: t(x.nameKey) })),
    ...(r.unlocks.nodes ?? []).map(n => ({ icon: R.nodes.get(n)?.icon ?? 'sigil', label: t(R.nodes.get(n)?.nameKey ?? n) })),
    ...(r.unlocks.tools ?? []).map(x => ({ icon: x, label: t(`tool.${x}`) })),
    ...R.trials.all().filter(x => x.processing && x.requires?.includes(r.id)).map(x => ({ icon: 'trial', label: t('codex.unlock.trial', { name: t(x.nameKey) }) })),
    ...(r.branch === 'drafting' && divisionLabel(r.id) ? [{ icon: 'dial', label: t('codex.snapStep', { v: divisionLabel(r.id) }) }] : []),
  ]
}

function RequirementList({ rows }: { rows: { key: string; content: React.ReactNode; done: boolean }[] }) {
  return <ul className="cx-requirement-checklist">{rows.map(({ key, content, done }) =>
    <li key={key} data-met={done}>
      <span>{content}</span>
      <span className="cx-requirement-status"><Icon name={done ? 'check' : 'goal'} size={13} />{t(done ? 'codex.requirements.met' : 'codex.requirements.pending')}</span>
    </li>)}</ul>
}

function ResearchRequirements({ research: r, onResearch, veiled = false }: { research: ResearchDef; onResearch: (id: string) => void; veiled?: boolean }) {
  const nf = useUI(s => s.settings.numberFormat)
  const required = new Set(veiled ? [] : [...r.requires, ...Object.keys(r.requiresLevels ?? {})])
  if (r.visibleAfterResearch) required.add(r.visibleAfterResearch)
  const researchLink = (id: string, level?: number) => {
    const q = R.research.must(id)
    const name = game.researchVisible(id) || game.researchDiscovered(id) ? t(q.nameKey) : t(q.gateRule ? 'codex.veiled.rule' : 'codex.veiled')
    return <button className="cx-research-ref" data-research-ref={id} onClick={() => onResearch(id)}>{level ? t('ui.text.4b6aec69f0', { p0: name, p1: level }) : name}</button>
  }
  const rows = [...required].map(key => {
    const level = veiled ? undefined : r.requiresLevels?.[key]
    const visibilityOnly = key === r.visibleAfterResearch && (veiled || !r.requires.includes(key) && level === undefined)
    return { key, content: <>{t('codex.requires', { list: '' })} {researchLink(key, level)}</>,
      done: game.researchLevel(key) >= (level ?? 1) || visibilityOnly && game.hasResearch(r.id) }
  })
  const tier = r.tier ?? 1
  if (tier > 1) rows.unshift({ key: 'tier', content: <>{t('codex.discovery.stage', { name: `ward.${tier}` })}</>, done: game.state.ward >= tier })
  if (r.gateRule) {
    const done = game.state.rules[r.gateRule] !== 'unknown'
    rows.push({ key: 'rule', content: <>{done ? t('codex.requirement.rule', { name: R.rules.must(r.gateRule).nameKey }) : t('codex.veiled.rule.help')}</>, done })
  }
  if (!veiled && r.levelCap && !game.researchMaxed(r.id)) {
    const limit = game.researchLimit(r.id)
    rows.push({ key: 'level-cap', content: <>{t('coating.phaseLimit', { n: limit, max: levelsOf(r) })}</>, done: game.researchLevel(r.id) < limit })
  }
  const flags = new Set([...(r.campaign === 'coating' ? ['ending'] : []), ...(r.visibleAfter ? [r.visibleAfter] : []), ...(!veiled && r.requiresFlag ? [r.requiresFlag] : [])])
  return <section className="cx-requirements" aria-label={t('codex.requirements.title')}
    data-research-lock={!game.researchMaxed(r.id) && !game.researchReady(r.id) ? r.id : undefined}>
    <h3>{t('codex.requirements.title')}</h3>
    {rows.length > 0 && <RequirementList rows={rows} />}
    {[...flags].map(flag => {
      const { rows: conditions, note } = researchApplicationChecklist(flag, nf, game)
      const visible = conditions.filter(row => !row.research || !required.has(row.research))
      return <div className="cx-requirement" key={flag} data-research-application={flag}>
        <strong>{t('codex.requirements.application')}</strong>
        <RequirementList rows={visible.map(({ text, done, research }) => ({ key: text, done,
          content: research ? <>{t('codex.requires', { list: '' })} {researchLink(research)}</> : <GlossaryText>{text}</GlossaryText> }))} />
        {note && <p className="dim"><GlossaryText>{note}</GlossaryText></p>}
      </div>
    })}
    {!rows.length && !flags.size && <span>{t('codex.relation.none')}</span>}
  </section>
}

export function ResearchDetail({ id, onRule, onResearch }: { id?: string; onRule: (rule: string) => void; onResearch: (id: string) => void }) {
  useLocale()
  useTicker(4)
  const nf = useUI(s => s.settings.numberFormat)
  if (!id) return <div className="cx-detail-empty serif">{t('flavor.codex.research')}</div>
  const r = R.research.must(id)
  const discovered = game.researchDiscovered(id)
  const explain = researchExplanationAvailable(game, id)
  if (!game.researchVisible(id) && !discovered) return <div className="cx-detail"><div className="cx-d-title serif">？</div>
    <ResearchRequirements research={r} onResearch={onResearch} veiled />
    <button className="btn ghost sm" data-wiki-research={id} onClick={()=>openWiki(referenceTargetForResearch(id))}><Icon name="codex" size={14}/>{t('wiki.ui.mechanism')}</button></div>
  const L = game.researchLevel(id)
  const max = levelsOf(r)
  const maxed = L >= max
  const ready = game.researchReady(id)
  const cost = game.researchCost(id)
  const discounted = game.researchDiscount(id) < 1
  const discoveryRules = game.researchDiscoveryRules(id)
  const afford = ready && game.canAfford(cost)
  const unlocks = unlockChips(r)
  const bulk = (L > 0 || game.state.life.reforges > 0) && max > 1 && ready ? game.researchBulk(id) : undefined
  const rule = r.branch === 'deepen' && r.gateRule ? R.rules.get(r.gateRule) : undefined
  const eff = r.show?.(L)
  const successors = successorsOf(id)
  return (
    <div className="cx-detail cx-detail-layout">
      <div className="cx-d-content">
        <div className="cx-d-meta"><span className="eyebrow">{t(`codex.branch.${r.branch}`)}</span>
          <button className="btn ghost sm" data-wiki-research={id} onClick={()=>openWiki(referenceTargetForResearch(id))}><Icon name="codex" size={14}/>{t('wiki.ui.mechanism')}</button>
        </div>
        <div className="cx-d-title serif">{t(r.nameKey)}</div>
        <p className="cx-d-desc"><GlossaryText>{explain ? researchDescription(r.id) : t('codex.description.locked')}</GlossaryText></p>
        {id.startsWith('r.coating.refine.')&&<PaintRefinement id={id}/>}
        {discounted && <div className="cx-discovery-info" data-research-discovery={id}>
          <span className="cx-discovery-badge">{t('codex.discovery.badge')}</span>
          <p>{t('codex.discovery.help')}</p>
          {discoveryRules.map(ruleId => {
            const found = R.rules.get(ruleId)
            return found ? <button key={ruleId} className="cx-research-ref" onClick={() => onRule(ruleId)}>{t('codex.discovery.via', { name: found.nameKey })}</button> : null
          })}
        </div>}
        {explain && rule && ruleRevealed(game, rule.id) && (
          <button className="cx-rule-ref" onClick={() => onRule(rule.id)}>
            <Icon name={rule.icon} size={14} /><span className="serif">{t(rule.nameKey)}</span><span className="dim">{ruleDesc(rule)}</span>
          </button>
        )}
        {explain && eff && (
          <div className="cx-eff mono">
            <span className="dim">{t('codex.level', { l: L, max })}</span>
            <span className="cx-eff-v">{tidyNums(eff.cur, nf)}</span>
            {!maxed && <><Icon name="chevronRight" size={12} /><span className="cx-eff-v next">{tidyNums(eff.next, nf)}</span></>}
          </div>
        )}
        {explain && /^r\.(course|album)\./.test(id) && <EngineeringRewards research={r} level={L} />}
        {(explain || ready) && unlocks.length > 0 && (
          <div className="cx-unlocks">
            {unlocks.map((u, i) => <span key={i} className="chip"><Icon name={u.icon} size={12} />{u.label}</span>)}
          </div>
        )}
        {explain && r.flavorKey && <p className="cx-flavor serif">{t(r.flavorKey)}</p>}
        {!maxed && <CostTable cost={cost} />}
        {bulk && bulk.levels > 1 && <div className="cx-req dim">{t('codex.bulk.cost', { n: bulk.levels })} <Cost cost={bulk.cost} /></div>}
        <ResearchRequirements research={r} onResearch={onResearch} />
        <div className="cx-req cx-relations dim">
          <span>{t('codex.successors', { list: '' })}</span>
          {successors.length ? successors.map(q => {
            const name = game.researchVisible(q.id) || game.researchDiscovered(q.id) ? t(q.nameKey) : t(q.gateRule ? 'codex.veiled.rule' : 'codex.veiled')
            return <button key={q.id} className="cx-research-ref" data-research-ref={q.id} onClick={() => onResearch(q.id)}>{name}</button>
          }) : <span>{t('codex.relation.none')}</span>}
        </div>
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
              const unlockResearch = unlockResearchOf(r.id)
              const discoveredResearch = unlockResearch && game.researchDiscount(unlockResearch.id) < 1
              return (
                <button key={r.id} data-rule={r.id} className={`cx-rule ${st} ${picked === r.id ? 'picked' : ''}`} onClick={() => onPick(r.id)}>
                  <Icon name={known ? r.icon : 'sigil'} size={20} />
                  <span className="serif">{known ? t(r.nameKey) : t('codex.rule.unknown')}</span>
                  <span className={`cx-rule-state ${st}`}>
                    {t(discoveredResearch && st === 'aware' ? 'codex.discovery.rule' : ruleStateKey(game, r.id))}{deep && st === 'mastered' && L > 0 ? ` · ${t('codex.lv', { l: L })}` : ''}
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

export function RuleDetail({ id, onResearch }: { id?: string; onResearch: (id: string) => void }) {
  useLocale()
  useTicker(4)
  if (!id) return <div className="cx-detail-empty serif">{t('flavor.codex.rules')}</div>
  const r = R.rules.must(id)
  const st = game.state.rules[r.id] ?? 'unknown'
  const known = ruleKnown(game, id)
  const revealed = ruleRevealed(game, id)
  const research = unlockResearchOf(r.id)
  const deep = deepeningOf(r.id)
  const paintPurchase = r.id.startsWith('paint.') ? paintLawStar(r.id.slice(6) as PaintLaw) : undefined
  const paintSky = paintPurchase && R.stars.must(paintPurchase).sky
  return (
    <div className="cx-detail cx-detail-layout">
      <div className="cx-d-content">
        <div className="eyebrow">{t(`studio.phase.${r.phase}`)}</div>
        <div className="cx-d-title serif">{known ? t(r.nameKey) : t('codex.rule.unknown')}</div>
        <button className="btn ghost sm" data-wiki-rule={id} onClick={()=>openWiki(referenceTargetForRule(id))}><Icon name="codex" size={14}/>{t('wiki.ui.mechanism')}</button>
        <p className="cx-d-desc"><GlossaryText>{revealed ? ruleDesc(r) : ruleHintAvailable(game, id) ? t(r.hintKey ?? `codex.rule.hint.${r.phase}`) : t('codex.description.locked')}</GlossaryText></p>
        {revealed && r.flavorKey && <p className="cx-flavor serif">{t(r.flavorKey)}</p>}
      </div>
      <div className="cx-d-foot">
        <span className={`chip ${st === 'mastered' ? 'gold' : ''}`}>{t(st === 'aware' && research && game.researchDiscount(research.id) < 1 ? 'codex.discovery.rule' : ruleStateKey(game, r.id))}</span>
        {paintSky && game.skyOpen(paintSky) && <button className="btn sm" onClick={() => { useUI.setState({starSky:paintSky,starFocus:paintPurchase}); useUI.getState().setView('stars') }}>{t('coating.starLink')}</button>}
        {st !== 'mastered' && research && (game.researchVisible(research.id) || game.researchDiscovered(research.id)) && <button className="cx-research-ref" onClick={() => onResearch(research.id)}>{t(game.researchDiscount(research.id) < 1 ? 'codex.discovery.research' : 'codex.via', { name: research.nameKey })}</button>}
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
          <div key={d.id} data-search-title={t(d.nameKey)} data-search-text={t(learned ? d.descKey : open ? d.hintKey : 'codex.description.locked')} className={`cx-tech panel ${learned ? 'learned' : open ? 'open' : 'locked'}`}>
            <div className="cx-tech-head">
              <Icon name={d.icon} size={20} />
              <span className="serif">{t(d.nameKey)}</span>
              {fresh.has(`tech:${d.id}`) && <i className="new-dot" />}
              <span className="spacer" />
              <span className={`cx-rule-state ${learned ? 'mastered' : ''}`}>{t(learned ? 'codex.tech.learned' : 'codex.tech.open')}</span>
            </div>
            <p className="cx-tech-body"><GlossaryText>{t(learned ? d.descKey : open ? d.hintKey : 'codex.description.locked')}</GlossaryText></p>
            <div className="cx-unlocks">
              {grants.map((g, i) => <span key={i} className={`chip ${learned ? 'gold' : ''}`}><Icon name={g.icon} size={12} />{g.label}</span>)}
            </div>
            {!learned && !open && d.requires?.length && (
              <div className="cx-req dim">{t('codex.requires', { list: d.requires.map(q => t(R.techniques.must(q).nameKey)).join(listSeparator()) })}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function Trials() {
  useLocale()
  const resumeStudio = useUI(s => s.resumeStudio)
  return (
    <div className="cx-techs">
      {[...R.trials.all()].filter(x => game.trialOpen(x.id)).sort((a, b) => a.order - b.order).map(d => {
        const rec = game.state.trials[d.id] ?? 0
        const reward = game.trialReward(d.id)
        return (
          <div key={d.id} data-search-title={t(d.nameKey)} data-search-text={t(d.descKey)} className={`cx-tech panel ${rec > 0 ? 'learned' : 'open'}`}>
            <div className="cx-tech-head">
              <Icon name={d.icon} size={20} />
              <span className="serif">{t(d.nameKey)}</span>
              <span className="spacer" />
              <span className={`cx-rule-state ${rec > 0 ? 'mastered' : ''}`}>{rec > 0 ? d.processing ? `${fmtQuality(rec)} /min` : `P ${fmtQuality(rec)}` : t('trial.none')}</span>
            </div>
            <p className="cx-tech-body"><GlossaryText>{t(d.descKey)}</GlossaryText></p>
            <div className="cx-unlocks">
              <span className={`chip ${rec > 0 ? 'gold' : ''}`}>{statName(d.reward.stat)} {fmtMul(reward)}{reward >= (d.reward.cap ?? 3) && <> {t('trial.reward.capped')}</>}</span>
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
  if (game.namedDiscovered(id, ley)) return <NamedCollection id={id} ley={ley} />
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

function NamedCollection({ id, ley = false }: { id: string; ley?: boolean }) {
  const ready = game.canCollectNamed(id, ley)
  const missing = ley ? [] : game.namedMissingPrimitives(id)
  return <div className="cx-named-collection" data-named-discovery={ley ? `ley:${id}` : id}>
    <span className="cx-discovery-badge">{t(ready ? 'named.collection.ready' : 'named.collection.locked')}</span>
    {!!missing.length && <span className="cx-req dim">{t('named.collection.missing', { list: missing.map(p => t(R.primitives.must(p).nameKey)).join(listSeparator()) })}</span>}
    {ley && !ready && <span className="cx-req dim">{t('named.collection.ley')}</span>}
    <button className="btn sm" data-collect-named={ley ? `ley:${id}` : id} disabled={!ready}
      onClick={() => { if (game.collectNamed(id, ley)) sfx('research') }}>{t('named.collection.action')}</button>
  </div>
}

export function NamedAtlas({ fresh }: { fresh: Set<string> }) {
  const previews=useSigilPreviews()
  useLocale()
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set())
  const flip = (id: string) => setFlipped(old => { const next = new Set(old); next.has(id) ? next.delete(id) : next.add(id); return next })
  const lockText = (progress: NamedProgress) => t('codex.named.dust.help', { progress:
    progress.primitives.filter(id => !game.isUnlocked('prim', id)).map(id => t(R.primitives.must(id).nameKey)).join(listSeparator()) })
  const major = visibleNamed({ ...game.state.namedDiscoveries, ...game.state.named }).filter(n => !n.minor).sort((x, y) => x.difficulty - y.difficulty)
  const curios = [
    ...visibleNamed({ ...game.state.namedDiscoveries, ...game.state.named }).filter(n => n.minor).map(n => ({ id: n.id, key: `named:${n.id}`, tier: n.minor!.tier, found: game.namedCollected(n.id), name: n.nameKey, flavor: n.flavorKey, reward: n.minor!.reward, doc: n.sample })),
    ...R.leyNamed.all().map(n => ({ id: n.id, key: `ley:${n.id}`, tier: n.minor?.tier ?? 5, found: game.namedCollected(n.id, true), name: n.nameKey, flavor: n.flavorKey!, reward: n.minor?.reward, doc: undefined })),
  ].sort((a, b) => a.tier - b.tier)
  const shown = curios
  return (
    <div className="cx-atlas">
      <div className="cx-atlas-head"><span className="eyebrow">{t('codex.named.major')}</span><Help title={t('codex.named.purchase')} article="named-reference" section="collection">{t('codex.named.purchase.help')}</Help></div>
      <div className="cx-named">
      {major.map(n => {
        const found = game.namedCollected(n.id)
        const discovered = found || game.namedDiscovered(n.id)
        const dusty = !found && !game.namedReady(n.id), back = discovered && flipped.has(n.id)
        const lock = dusty ? lockText(n.progress) : undefined
        const doc = discovered && previews ? n.sample?.() : undefined
        return (
          <Tip key={n.id} content={lock}><div data-atlas-entry={`named:${n.id}`} data-search-title={discovered ? t(n.nameKey) : undefined} className={`cx-named-card panel ${found ? 'found' : ''} ${dusty && !discovered ? 'dusty' : ''} ${discovered && !found ? 'discovered' : ''}`}>
            <div className="cx-named-fig">{discovered && !back && !previews ? <PreviewPlaceholder size={150}/> : discovered && !back && doc ? <SigilThumb doc={doc} size={150} glow /> : <div className="cx-named-veil serif">？</div>}</div>
            <div className="cx-named-name serif">{discovered ? t(n.nameKey) : dusty ? t('codex.named.dust', { name: t('codex.named.unknown') }) : found ? t(n.nameKey) : t('codex.named.unknown')}{fresh.has(`named:${n.id}`) && <i className="new-dot" />}</div>
            {discovered && !back ? <div className={found ? 'cx-named-bonus mono' : 'cx-collection-preview'}>
              {!found && <span>{t('named.collection.reward')} </span>}<GlossaryText>{namedBonusText(n.id)}</GlossaryText>
            </div> : <div className="dim">{'★'.repeat(n.difficulty)}</div>}
            <p className="cx-flavor serif">{dusty && !discovered ? lock : t(discovered && !back ? n.flavorKey : `${n.flavorKey}.riddle`)}</p>
            <button className="btn ghost sm" data-wiki-named={n.id} onClick={()=>openWiki(referenceTargetForNamed(n.id))}><Icon name="codex" size={14}/>{t('wiki.ui.mechanism')}</button>
            {found && <span className="cx-collection-state">{t('named.collection.collected')}</span>}
            {discovered && <button className="btn sm ghost" aria-pressed={back} onClick={() => flip(n.id)}>{t(back ? 'codex.named.flip.front' : 'codex.named.flip.riddle')}</button>}
            {!found && <NamedPurchase id={n.id} />}
          </div></Tip>
        )
      })}
      </div>
      <div className="cx-atlas-head"><span className="eyebrow">{t('codex.named.curio')}</span><Help title={t('codex.named.curio')} article="named-reference" section="collection">{t('codex.named.curio.help')}</Help></div>
      <div className="cx-curios">
        {shown.map(c => {
          const ley = c.key.startsWith('ley:')
          const discovered = c.found || game.namedDiscovered(c.id, ley)
          const dusty = !c.found && !(ley ? game.leyNamedReady(c.id) : game.namedReady(c.id)), back = discovered && flipped.has(c.key)
          const lock = dusty ? ley ? t('codex.named.dust.help', { progress: t('rs.ley') }) : lockText(R.named.must(c.id).progress) : undefined
          return <Tip key={c.key} content={lock}><div data-atlas-entry={c.key} data-search-title={discovered ? t(c.name) : undefined} className={`cx-curio panel ${c.found ? 'found' : ''} ${dusty && !discovered ? 'dusty' : ''} ${discovered && !c.found ? 'discovered' : ''}`}>
            <div className="cx-curio-fig">{discovered && !back && !previews ? <PreviewPlaceholder size={72}/> : discovered && !back && c.doc ? <SigilThumb doc={c.doc()} size={72} /> : <span className="cx-curio-veil serif">{discovered && !back ? <Icon name={ley ? R.leyNamed.must(c.id).icon : 'stars'} size={36} /> : '？'}</span>}</div>
            <div className="cx-curio-text">
              <div className="cx-curio-name serif">{discovered ? t(c.name) : dusty ? t('codex.named.dust', { name: t('codex.named.curio.unknown') }) : c.found ? t(c.name) : t('codex.named.curio.unknown')}<span className="mono dim cx-curio-tier">{ROMAN[c.tier - 1]}</span>{fresh.has(c.key) && <i className="new-dot" />}</div>
              {discovered && !back && <div className={c.found ? 'cx-curio-reward' : 'cx-collection-preview'}>{!c.found && <span>{t('named.collection.reward')} </span>}<GlossaryText>{c.reward ? curioRewardSummary(c.reward) : t('toast.ley.named.body', { weight: fmt(R.leyNamed.must(c.id).weight) })}</GlossaryText></div>}
              <p className="cx-curio-verse serif">{dusty && !discovered ? lock : t(discovered && !back ? c.flavor : `${c.flavor}.riddle`)}</p>
              <button className="btn ghost sm" data-wiki-named={ley?undefined:c.id} data-wiki-ley-named={ley?c.id:undefined} onClick={()=>openWiki(referenceTargetForNamed(c.id,ley))}><Icon name="codex" size={14}/>{t('wiki.ui.mechanism')}</button>
              {c.found && <span className="cx-collection-state">{t('named.collection.collected')}</span>}
              {discovered && <button className="btn sm ghost" aria-pressed={back} onClick={() => flip(c.key)}>{t(back ? 'codex.named.flip.front' : 'codex.named.flip.riddle')}</button>}
              {!c.found && <NamedPurchase id={c.id} ley={ley} />}
            </div>
          </div></Tip>
        })}
      </div>
    </div>
  )
}
const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ']

/** Prefer an unfinished entry in the current chapter, while keeping the entire tree open. */
function researchTarget(branch?: ResearchDef['branch']) {
  const visible = R.research.all().filter(r => !r.disabled && !r.retired && (branch ? r.branch === branch : r.branch !== 'ink') && (game.researchVisible(r.id) || game.researchDiscovered(r.id)))
  const ready = visible.filter(r => game.researchReady(r.id) && game.researchLevel(r.id) < levelsOf(r))
  return ready.find(r => (r.tier ?? 1) === game.state.ward) ?? ready[0] ?? visible.find(r => (r.tier ?? 1) === game.state.ward) ?? visible[0]
}

function ResearchTools({ onJump, onlyReady, setOnlyReady }: { onJump: (b: ResearchDef['branch']) => void; onlyReady: boolean; setOnlyReady: (v: boolean) => void }) {
  useLocale()
  useTicker(2)
  const visible = R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink' && (game.researchVisible(r.id) || game.researchDiscovered(r.id)))
  const branches = BRANCHES.filter(b => visible.some(r => r.branch === b))
  const n = visible.filter(r => game.researchReady(r.id) && game.researchLevel(r.id) < levelsOf(r)).length
  return (
    <div className="cx-tools">
      {branches.map(b => <button key={b} className="cx-jump" onClick={() => { onJump(b); sfx('tap') }}>{t(`codex.branch.${b}`)}</button>)}
      <span className="cx-tools-sep" />
      <button className={`cx-jump filter ${onlyReady ? 'on' : ''}`} aria-pressed={onlyReady} onClick={() => { setOnlyReady(!onlyReady); sfx('tap') }}>
        {t('codex.filter.ready')}<span className="mono cx-jump-n">{n}</span>
      </button>
    </div>
  )
}

export function Codex() {
  const panelStyle = usePanelLayout('codex')
  const mobile = useDevice(s => s.mobile)
  const reduceMotion = useUI(s => s.settings.reduceMotion)
  const wasResearch = useRef(false)
  const projectsSelected = useSheets(s => s.open.codex === 'projects')
  const locale = useLocale()
  const gv = useGameChange()
  const focus = useUI(s => s.codexFocus)
  const passiveFocus = useUI(s => s.codexFocusPassive)
  const [tab, setTab] = useState<Tab>('research')
  const [picked, setPicked] = useState<string | undefined>()
  const pickEntry = (id: string, openDetails = true) => {
    setPicked(id)
    openSheet('codex', isMobile() && openDetails ? 'main' : null)
  }
  const [focusOn, setFocusOn] = useState<{ sel: string; nonce: number; align?: 'center' | 'start'; fit?: boolean } | undefined>(() => {
    if (focus) return undefined
    const first = researchTarget()
    return first ? { sel: `[data-guide="res-${first.id}"]`, nonce: 0, fit: true } : undefined
  })
  const [onlyReady, setOnlyReady] = useState(false)
  const jumpResearch = (branch?: ResearchDef['branch']) => {
    const target = researchTarget(branch)
    setFocusOn(f => ({ sel: target ? `[data-guide="res-${target.id}"]` : `[data-branch="${branch ?? BRANCHES[0]}"]`, nonce: (f?.nonce ?? 0) + 1, align: target ? 'center' : 'start', fit: !!target }))
  }
  const showResearch = (id: string, mode: 'details' | 'locate' | 'passive' = 'details') => {
    setTab('research')
    if (mode === 'passive') { setPicked(undefined); openSheet('codex', null) } else pickEntry(id, mode === 'details' && !wasResearch.current)
    setFocusOn(f => ({ sel: `[data-guide="res-${id}"]`, nonce: (f?.nonce ?? 0) + 1, fit: true }))
  }
  const showRule = (id: string) => { setTab('rules'); pickEntry(id); setFocusOn(f => ({ sel: `[data-rule="${id}"]`, nonce: (f?.nonce ?? 0) + 1 })) }
  const searchSource = useMemo<SearchSource>(() => ({ view: 'codex', scope: `codex.${tab}`, title: t(`codex.tab.${tab}`),
    items: codexSearchItems(game, tab, id => tab === 'named' ? useUI.getState().focusCodex(id) : showResearch(id), showRule),
  }), [tab, gv, locale])
  usePageSearchSource(searchSource)
  useLayoutEffect(() => {
    if (!focus) return
    const rule = R.rules.get(focus)
    if (rule) {
      const deep = deepeningOf(rule.id)
      const unlock = unlockResearchOf(rule.id)
      const rs = unlock && (game.researchVisible(unlock.id) || game.researchDiscovered(unlock.id)) && !game.hasResearch(unlock.id) ? unlock.id
        : deep && game.researchVisible(deep.id) ? deep.id : undefined
      if (rs) showResearch(rs)
      else showRule(focus)
    } else if (R.research.get(focus)) showResearch(focus, passiveFocus ? 'passive' : 'details')
    else if (R.named.get(focus) || focus.startsWith('ley:') && R.leyNamed.get(focus.slice(4))) {
      setTab('named'); setPicked(undefined)
      const entry = focus.startsWith('ley:') ? focus : `named:${focus}`
      setFocusOn(f => ({ sel: `[data-atlas-entry="${entry}"]`, nonce: (f?.nonce ?? 0) + 1, fit: true }))
    } else if (R.techniques.get(focus)) { setTab('techniques'); setPicked(undefined) }
    useUI.setState({ codexFocus: undefined, codexFocusPassive: false })
  }, [focus, passiveFocus])
  // A deep link on entry may open phone details. Later links keep the moving tree in view.
  useEffect(() => { wasResearch.current = tab === 'research' }, [tab])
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
  const projectsOpen = tab === 'research' && projectsSelected
  const details = tab === 'research' ? <ResearchDetail id={picked} onRule={showRule} onResearch={showResearch} /> : <RuleDetail id={picked} onResearch={showResearch} />
  const projects = projectsOpen && <Projects onPick={id => showResearch(id, 'locate')} />
  const projectLabel = <><Icon name="goal" size={15} />{t('projects.title')}</>
  return (
    <div className={`view codex ${tab === 'research' ? 'cx-research-view' : ''}`} data-panel-layout="codex" style={panelStyle}>
      <div className="cx-main">
        <div className="cx-tabs">
          {[...TABS, ...(R.trials.all().some(x => game.trialOpen(x.id)) ? ['trials' as Tab] : [])].map(k => (
            <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => { setTab(k); setPicked(undefined); openSheet('codex', null); if (k === 'research') jumpResearch(); sfx('tap') }}>
              {t(`codex.tab.${k}`)}{k !== tab && unvisited.has(k) && <i className="tb-dot" />}
            </button>
          ))}
          <span className="spacer" />
          <Help title={t('codex.title')}>{t(`codex.help.${tab}`)}</Help>
        </div>
        {tab === 'research' && <ResearchTools onJump={jumpResearch} onlyReady={onlyReady} setOnlyReady={setOnlyReady} />}
        {tab === 'research' ? <div className="cx-research-workspace">
          <PanCanvas className="cx-body cx-research-canvas" resetKey={tab} focus={focusOn} smoothFocus={!reduceMotion} pad={12} minZoom={0.25} zoomOnWheel>
            <ResearchTree onPick={id => pickEntry(id, false)} picked={projectsOpen ? undefined : picked} selection={picked} fresh={fresh} onlyReady={onlyReady} />
          </PanCanvas>
        </div> : <PanCanvas className="cx-body" zoomOnWheel fill resetKey={tab} focus={focusOn}>
          {tab === 'rules' && <RuleCards onPick={pickEntry} picked={picked} fresh={fresh} />}
          {tab === 'techniques' && <Techniques fresh={fresh} />}
          {tab === 'named' && <NamedAtlas fresh={fresh} />}
          {tab === 'trials' && <Trials />}
        </PanCanvas>}
      </div>
      {side && (
        <SidePanel id="codex.right" title={t(projectsOpen ? 'projects.title' : 'codex.detail')} readingId={projectsOpen ? 'projects' : undefined}>
          {mobile && tab === 'research' ? <MobileSheet id="codex" readingId={projectsOpen ? 'projects' : undefined}
            barAction={picked && <ResearchAction research={R.research.must(picked)} />} tabs={[
            { id: 'main', label: t('codex.detail'), content: <aside className="cx-side panel">{details}</aside> },
            { id: 'projects', label: projectLabel, guide: 'stage-projects', content: projects },
          ]} /> : <MobileSheet id="codex" peek={<span className="m-peek-title">{t('codex.detail')}</span>}>
            <aside className="cx-side panel">
              {tab === 'research' && <div className="cx-inspector-switch" role="group" aria-label={t('codex.tab.research')}>
                <button type="button" aria-pressed={!projectsOpen} onClick={() => openSheet('codex', null)}>{t('projects.details')}</button>
                <button type="button" aria-pressed={projectsOpen} data-guide="stage-projects" onClick={() => openSheet('codex', 'projects')}>{projectLabel}</button>
              </div>}
              {projectsOpen ? projects : details}
            </aside>
          </MobileSheet>}
        </SidePanel>
      )}
    </div>
  )
}
