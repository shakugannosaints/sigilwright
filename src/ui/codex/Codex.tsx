import { useEffect, useState } from 'react'
import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'
import { addShape } from '../../core/sigil/ops'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Icon } from '../kit/Icon'
import { Help } from '../kit/Tip'
import { ResGlyph } from '../shell/TopBar'
import { SigilThumb } from '../sigil/render'
import { sfx } from '../audio/sfx'

type Tab = 'research' | 'rules' | 'named'

const CW = 188, CH = 86, GX = 64, GY = 26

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

function ResearchTree({ onPick, picked, fresh }: { onPick: (id: string) => void; picked?: string; fresh: Set<string> }) {
  useTicker(4)
  const all = R.research.all()
  const cols = Math.max(...all.map(r => r.col)) + 1
  const rows = Math.max(...all.map(r => r.row)) + 1
  const pos = (id: string) => { const r = R.research.must(id); return { x: r.col * (CW + GX), y: r.row * (CH + GY) } }
  return (
    <div className="cx-tree" style={{ width: cols * (CW + GX) - GX, height: rows * (CH + GY) - GY }}>
      <svg className="cx-links" width={cols * (CW + GX)} height={rows * (CH + GY)}>
        {all.flatMap(r => r.requires.map(q => {
          const a = pos(q), b = pos(r.id)
          const x1 = a.x + CW, y1 = a.y + CH / 2, x2 = b.x, y2 = b.y + CH / 2
          const done = game.hasResearch(q)
          const mx = (x1 + x2) / 2
          return <path key={`${q}-${r.id}`} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} className={done ? 'on' : ''} />
        }))}
      </svg>
      {all.map(r => {
        const p = pos(r.id)
        const done = game.hasResearch(r.id)
        const visible = game.researchVisible(r.id)
        const ready = game.researchReady(r.id)
        const afford = ready && game.canAfford(r.cost)
        const cls = done ? 'done' : !visible ? 'veiled' : ready ? (afford ? 'ready afford' : 'ready') : 'locked'
        return (
          <button key={r.id} data-guide={`res-${r.id}`} className={`cx-node ${cls} ${picked === r.id ? 'picked' : ''}`} style={{ left: p.x, top: p.y, width: CW, height: CH }}
            onClick={() => { if (picked === r.id && afford && game.research(r.id)) sfx('research'); else onPick(r.id) }}>
            {visible ? (
              <>
                <div className="cx-node-head"><Icon name={r.icon} size={16} /><span className="serif">{t(r.nameKey)}</span>{done && <Icon name="check" size={14} className="cx-check" />}{!done && fresh.has(`r:${r.id}`) && <i className="new-dot" />}</div>
                {!done && <Cost cost={r.cost} />}
                {done && <span className="cx-done-label">{t('codex.researched')}</span>}
              </>
            ) : (
              <div className="cx-veil"><span className="serif">？</span><span className="dim">{t('codex.veiled')}</span></div>
            )}
          </button>
        )
      })}
    </div>
  )
}

function ResearchDetail({ id }: { id?: string }) {
  useTicker(4)
  if (!id) return <div className="cx-detail-empty serif">{t('flavor.codex.research')}</div>
  const r = R.research.must(id)
  if (!game.researchVisible(id)) return <div className="cx-detail"><div className="cx-d-title serif">？</div><p className="dim">{t('codex.veiled.help')}</p></div>
  const done = game.hasResearch(id)
  const ready = game.researchReady(id)
  const afford = ready && game.canAfford(r.cost)
  const unlocks = [
    ...(r.unlocks.prims ?? []).map(p => ({ icon: R.primitives.get(p)?.icon ?? 'sigil', label: t(R.primitives.get(p)?.nameKey ?? p) })),
    ...(r.unlocks.constructs ?? []).map(c => ({ icon: R.constructs.get(c)?.icon ?? 'sigil', label: t(R.constructs.get(c)?.nameKey ?? c) })),
    ...(r.unlocks.rules ?? []).map(c => ({ icon: R.rules.get(c)?.icon ?? 'sigil', label: t(R.rules.get(c)?.nameKey ?? c) })),
    ...R.rules.all().filter(x => x.research === id && !(r.unlocks.rules ?? []).includes(x.id)).map(x => ({ icon: x.icon, label: t(x.nameKey) })),
    ...(r.unlocks.nodes ?? []).map(n => ({ icon: R.nodes.get(n)?.icon ?? 'sigil', label: t(R.nodes.get(n)?.nameKey ?? n) })),
    ...(r.unlocks.tools ?? []).map(x => ({ icon: x, label: t(`tool.${x}`) })),
  ]
  return (
    <div className="cx-detail">
      <div className="eyebrow">{t('codex.tab.research')}</div>
      <div className="cx-d-title serif">{t(r.nameKey)}</div>
      <p className="cx-d-desc">{t(r.descKey)}</p>
      {unlocks.length > 0 && (
        <div className="cx-unlocks">
          {unlocks.map((u, i) => <span key={i} className="chip"><Icon name={u.icon} size={12} />{u.label}</span>)}
        </div>
      )}
      {r.flavorKey && <p className="cx-flavor serif">{t(r.flavorKey)}</p>}
      <div className="cx-d-foot">
        {done ? <span className="chip gold"><Icon name="check" size={12} />{t('codex.researched')}</span> : (
          <>
            <Cost cost={r.cost} />
            <button className="btn primary" disabled={!afford} onClick={() => { if (game.research(id)) sfx('research') }}>{t('codex.research')}</button>
          </>
        )}
      </div>
      {!done && !ready && r.requires.length > 0 && <div className="cx-req dim">{t('codex.requires', { list: r.requires.map(q => t(R.research.must(q).nameKey)).join('、') })}</div>}
    </div>
  )
}

function RuleCards({ onPick, picked, fresh }: { onPick: (id: string) => void; picked?: string; fresh: Set<string> }) {
  const phases = ['core', 'structure', 'global', 'load'] as const
  return (
    <div className="cx-rules">
      {phases.map(ph => (
        <div key={ph} className="cx-rule-group">
          <div className="eyebrow">{t(`studio.phase.${ph}`)}</div>
          <div className="cx-rule-grid">
            {R.rules.all().filter(r => r.phase === ph && r.id !== 'ld.settle').sort((a, b) => a.order - b.order).map(r => {
              const st = game.state.rules[r.id] ?? 'unknown'
              const known = st !== 'unknown' || r.discovery === 'research'
              return (
                <button key={r.id} className={`cx-rule ${st} ${picked === r.id ? 'picked' : ''}`} onClick={() => onPick(r.id)}>
                  <Icon name={known ? r.icon : 'sigil'} size={20} />
                  <span className="serif">{known ? t(r.nameKey) : t('codex.rule.unknown')}</span>
                  <span className={`cx-rule-state ${st}`}>{t(`codex.state.${st}`)}{fresh.has(`rule:${r.id}`) && <i className="new-dot" />}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function RuleDetail({ id }: { id?: string }) {
  if (!id) return <div className="cx-detail-empty serif">{t('flavor.codex.rules')}</div>
  const r = R.rules.must(id)
  const st = game.state.rules[r.id] ?? 'unknown'
  const known = st !== 'unknown' || r.discovery === 'research'
  const research = r.research ? R.research.get(r.research) : undefined
  return (
    <div className="cx-detail">
      <div className="eyebrow">{t(`studio.phase.${r.phase}`)}</div>
      <div className="cx-d-title serif">{known ? t(r.nameKey) : t('codex.rule.unknown')}</div>
      <p className="cx-d-desc">{known ? t(r.descKey) : t(`codex.rule.hint.${r.phase}`)}</p>
      {known && r.flavorKey && <p className="cx-flavor serif">{t(r.flavorKey)}</p>}
      <div className="cx-d-foot">
        <span className={`chip ${st === 'mastered' ? 'gold' : st === 'aware' ? 'ley' : ''}`}>{t(`codex.state.${st}`)}</span>
        {st !== 'mastered' && research && game.researchVisible(research.id) && <span className="dim">{t('codex.via', { name: research.nameKey })}</span>}
      </div>
    </div>
  )
}

function namedDoc(id: string): SigilDoc {
  let d = emptyDoc()
  if (id === 'named.seed') {
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: 0.33 }).doc
    for (let i = 0; i < 6; i++) { const a = Math.PI / 2 + (i * Math.PI) / 3; d = addShape(d, 'circle', { cx: 0.33 * Math.cos(a), cy: 0.33 * Math.sin(a), r: 0.33 }).doc }
  } else {
    d = addShape(d, 'tri', { cx: 0, cy: 0, R: 1, rot: Math.PI / 2 }).doc
    d = addShape(d, 'tri', { cx: 0, cy: 0, R: 1, rot: -Math.PI / 2 }).doc
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: 0.5 }).doc
  }
  return d
}

function NamedAtlas({ fresh }: { fresh: Set<string> }) {
  return (
    <div className="cx-named">
      {R.named.all().map(n => {
        const found = !!game.state.named[n.id]
        const doc = namedDoc(n.id)
        return (
          <div key={n.id} className={`cx-named-card panel ${found ? 'found' : ''}`}>
            <div className="cx-named-fig">{found ? <SigilThumb doc={doc} size={150} glow /> : <div className="cx-named-veil serif">？</div>}</div>
            <div className="cx-named-name serif">{found ? t(n.nameKey) : t('codex.named.unknown')}{fresh.has(`named:${n.id}`) && <i className="new-dot" />}</div>
            {found ? <div className="cx-named-bonus mono">{t(n.bonusKey)}</div> : <div className="dim">{'★'.repeat(n.difficulty)}</div>}
            <p className="cx-flavor serif">{t(found ? n.flavorKey : `${n.flavorKey}.riddle`)}</p>
          </div>
        )
      })}
    </div>
  )
}

export function Codex() {
  const gv = useGameChange()
  const focus = useUI(s => s.codexFocus)
  const [tab, setTab] = useState<Tab>('research')
  const [picked, setPicked] = useState<string | undefined>()
  useEffect(() => {
    if (!focus) return
    const rule = R.rules.get(focus)
    if (rule) {
      const rs = rule.research && game.researchVisible(rule.research) ? rule.research : undefined
      if (rs) { setTab('research'); setPicked(rs) } else { setTab('rules'); setPicked(focus) }
    } else if (R.research.get(focus)) { setTab('research'); setPicked(focus) }
    useUI.setState({ codexFocus: undefined })
  }, [focus])
  // Opening the codex clears the navigation badge. Entries that were new during this
  // visit stay marked until the codex closes; tab dots lead to the tabs holding them.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  const [unvisited, setUnvisited] = useState<Set<Tab>>(() => new Set())
  useEffect(() => {
    const keys = game.codexNews()
    if (!keys.length) return
    const tabs = new Set<Tab>()
    for (const k of (['research', 'rules', 'named'] as Tab[])) if (game.codexNews(k).length) tabs.add(k)
    setFresh(f => new Set([...f, ...keys]))
    setUnvisited(u => { const n = new Set([...u, ...tabs]); n.delete(tab); return n })
    game.markSeen(keys)
  }, [gv])
  useEffect(() => setUnvisited(u => { if (!u.has(tab)) return u; const n = new Set(u); n.delete(tab); return n }), [tab])
  return (
    <div className="view codex">
      <div className="cx-main">
        <div className="cx-tabs">
          {(['research', 'rules', 'named'] as Tab[]).map(k => (
            <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => { setTab(k); setPicked(undefined); sfx('tap') }}>
              {t(`codex.tab.${k}`)}{k !== tab && unvisited.has(k) && <i className="tb-dot" />}
            </button>
          ))}
          <span className="spacer" />
          <Help title={t('codex.title')}>{t(`codex.help.${tab}`)}</Help>
        </div>
        <div className="cx-body scroll">
          {tab === 'research' && <ResearchTree onPick={setPicked} picked={picked} fresh={fresh} />}
          {tab === 'rules' && <RuleCards onPick={setPicked} picked={picked} fresh={fresh} />}
          {tab === 'named' && <NamedAtlas fresh={fresh} />}
        </div>
      </div>
      {tab !== 'named' && (
        <aside className="cx-side panel">
          {tab === 'research' ? <ResearchDetail id={picked} /> : <RuleDetail id={picked} />}
        </aside>
      )}
    </div>
  )
}

