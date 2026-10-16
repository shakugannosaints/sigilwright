import { useEffect, useRef } from 'react'
import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { useShellDisplay } from '../shell/ShellDisplay'
import { MobileSheet } from '../kit/MobileSheet'
import { useReadingZoom } from '../kit/readingZoom'
import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import Decimal from 'break_eternity.js'
import { listSeparator, t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Help, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { ResGlyph } from '../shell/TopBar'
import { sfx } from '../audio/sfx'
import { BAL } from '../../content/economy/balance'
import { STAR_SKIES, SKY_CURRENCY, type StarSky } from '../../core/economy/types'
import { isPaintSky } from '../../core/paint/stars'
import { useDevice } from '../kit/device'
import { requestReforge } from '../shell/reforge'
import { curveRequirementText } from '../kit/calculations'
import { PrestigeForecast } from '../shell/PrestigeForecast'
import { logProgress } from './progress'
import { starDegree, STAR_NOTES } from './melody'
import { StarDust, useStarMusic } from './StarMusic'
import { MAX_STAR_ZOOM, MIN_STAR_ZOOM, useStarCamera } from './useStarCamera'

type Sky = StarSky
const FAR = [[880, 70], [925, 110], [905, 160], [955, 150], [940, 60], [870, 130], [980, 95]]
const paintLabelLines = (label: string): string[] => {
  const lines: string[] = []
  let current = ''
  for (const word of label.split(/(?<=-)|\s+/).filter(Boolean)) {
    const next = current + (current && !current.endsWith('-') ? ' ' : '') + word
    if (current && next.length > 15) { lines.push(current); current = word }
    else current = next
  }
  return [...lines, current]
}

/** Stardust per minute now vs. the run's best: the classic prestige-timing cue. */
function ReforgeTiming({ gain }: { gain: Decimal }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const rate = game.state.run.time > 0 ? gain.div(game.state.run.time / 60) : new Decimal(0)
  const peak = Decimal.max(rate, useShellDisplay().display?.reforge?.peak ?? 0)
  const past = peak.gt(0) && rate.lt(peak.mul(0.95))
  return (
    <span className={`rf-timing mono ${past ? 'ready' : ''}`}>
      {t('reforge.rate', { r: fmt(rate, nf), p: fmt(peak, nf) })}
      <i className="rf-state">{t(past ? 'reforge.state.past' : 'reforge.state.rising')}</i>
      <Help title={t('reforge.timing')}>{t('reforge.timing.help')}</Help>
    </span>
  )
}

function ReforgePanel({ pending }: { pending: boolean }) {
  useLocale()
  useTicker(4)
  const nf = useUI(s => s.settings.numberFormat)
  const s = game.state
  const display = useShellDisplay().display?.reforge
  const gain = display?.gain ?? new Decimal(0), can = display?.can ?? false
  const total = s.run.manaTotal
  const prestige = R.prestige.must('reforge')
  const threshold = new Decimal(prestige.thresholdForState?.(s) ?? prestige.threshold)
  // Mana needed for the next whole stardust.
  const mul = game.stats.getD('stardust.mul')
  const nextAt = new Decimal(gain.div(mul).floor().add(1).pow(2).mul(BAL.reforge.div)).max(threshold)
  return (
    <div className="reforge panel" aria-busy={pending}>
      <div className="rf-head">
        <Icon name="reforge" size={18} />
        <span className="serif rf-title">{t('reforge.name')}</span>
        <span className="spacer" />
        <Help title={t('reforge.name')}>{t('reforge.help')}</Help>
      </div>
      <div className="rf-body">
        <div className="rf-col">
          <span className="eyebrow">{t('reforge.runMana')}</span>
          <span className="mono rf-num"><ResGlyph id="mana" size={16} />{fmt(total, nf)}</span>
          {!can && <div className="gauge thin"><i style={{ width: `${logProgress(total, threshold) * 100}%` }} /></div>}
          {!can && <span className="dim mono rf-sub">{t('reforge.goal', { n: fmt(threshold, nf) })}</span>}
          {can && <span className="dim mono rf-sub">{t('reforge.next', { n: fmt(nextAt, nf) })}</span>}
          {can && <ReforgeTiming gain={gain} />}
        </div>
        <div className="rf-col right">
          <span className="eyebrow">{t('reforge.gain')}</span>
          <span className="mono rf-num gold"><ResGlyph id="stardust" size={16} />+{fmt(gain, nf)}</span>
          <button data-guide="reforge-go" className="btn primary" disabled={pending || !can} onClick={requestReforge}>{t('reforge.do')}</button>
        </div>
      </div>
      <PrestigeForecast layer="reforge" />
    </div>
  )
}

function AscendPanel({ pending }: { pending: boolean }) {
  useLocale()
  useTicker(4)
  const nf = useUI(s => s.settings.numberFormat)
  const setModal = useUI(s => s.setModal)
  const s = game.state
  const display = useShellDisplay().display?.ascend
  const gain = display?.gain ?? new Decimal(0), can = display?.can ?? false
  const gate = s.stars.includes('s2.gate')
  const total = display?.total ?? s.prestige.dustCycle
  const dustCost = s.prestige.crownClaimed.add(1).pow(2).mul(BAL.v5.prestige.crownDiv)
  return (
    <div className="reforge ascend panel" aria-busy={pending}>
      <div className="rf-head">
        <Icon name="ascend" size={18} />
        <span className="serif rf-title">{t('ascend.name')}</span>
        <span className="spacer" />
        <Help title={t('ascend.name')}>{t('ascend.help')}</Help>
      </div>
      <div className="rf-body">
        <div className="rf-col">
          <span className="eyebrow">{t('ascend.need')}</span>
          <span className={`as-req ${gate ? 'ok' : ''}`}><Icon name={gate ? 'check' : 'star'} size={12} />{t('ascend.req.gate', { name: t('star2.gate') })}</span>
          <span className={`as-req ${total.gte(dustCost) ? 'ok' : ''}`}><Icon name={total.gte(dustCost) ? 'check' : 'reforge'} size={12} />{t('ascend.req.dust', { have: fmt(total, nf), n: fmt(dustCost, nf) })}</span>
          <span className="as-req"><Icon name="ascend" size={12} />{t('ascend.req.cycle', { claimed: fmt(s.prestige.crownCycle, nf) })}</span>
          {!total.gte(dustCost) && <div className="gauge thin"><i style={{ width: `${logProgress(total, dustCost) * 100}%` }} /></div>}
        </div>
        <div className="rf-col right">
          <span className="eyebrow">{t('ascend.gain')}</span>
          <span className="mono rf-num crown"><ResGlyph id="crown" size={16} />+{fmt(gain, nf)}</span>
          <button className="btn primary" disabled={pending || !can} onClick={() => setModal({
            kind: 'confirm', prestige: 'ascend', titleKey: 'ascend.confirm.title', bodyKey: 'ascend.confirm.body', params: { n: fmt(gain, nf) }, confirmKey: 'ascend.confirm.go',
            onConfirm: () => { if (game.ascend().gt(0)) sfx('reforge') },
          })}>{t('ascend.do')}</button>
        </div>
      </div>
      <PrestigeForecast layer="ascend" />
    </div>
  )
}

function UnityPanel({ pending }: { pending: boolean }) {
  useLocale()
  useTicker(4)
  const nf = useUI(s => s.settings.numberFormat)
  const setModal = useUI(s => s.setModal)
  const s = game.state
  const curveNeed = game.stats.get('unity.designP')
  const requirements = curveRequirementText(curveNeed, nf)
  const display = useShellDisplay().display?.unity
  const crowns = display?.crowns ?? s.prestige.crownCycle
  const need = s.prestige.sealClaimed.add(1).pow(4 / 3).mul(BAL.v5.prestige.sealDiv)
  const p = display?.p ?? 0, gain = display?.gain ?? new Decimal(0), can = display?.can ?? false
  return (
    <div className="reforge ascend unity panel" aria-busy={pending}>
      <div className="rf-head">
        <Icon name="seal" size={18} />
        <span className="serif rf-title">{t('unity.name')}</span>
        <span className="spacer" />
        <Help title={t('unity.name')}>{t('unity.help', { requirements })}</Help>
      </div>
      <div className="rf-body">
        <div className="rf-col">
          <span className="eyebrow">{t('ascend.need')}</span>
          <span className={`as-req ${crowns.gte(need) ? 'ok' : ''}`}><Icon name={crowns.gte(need) ? 'check' : 'ascend'} size={12} />{t('unity.req.ledger', { have: fmt(crowns, nf), n: fmt(need, nf) })}</span>
          {!crowns.gte(need) && <div className="gauge thin"><i style={{ width: `${crowns.div(need).clamp(0, 1).toNumber() * 100}%` }} /></div>}
          <span className={`as-req ${p >= curveNeed ? 'ok' : ''}`}><Icon name={p >= curveNeed ? 'check' : 'rose'} size={12} />{t('unity.req.curve', { requirements })}</span>
          {p < curveNeed && <div className="gauge thin"><i style={{ width: `${Math.min(1, p / curveNeed) * 100}%` }} /></div>}
        </div>
        <div className="rf-col right">
          <span className="eyebrow">{t('unity.gain')}</span>
          <span className="mono rf-num seal"><ResGlyph id="seal" size={16} />+{fmt(gain, nf)}</span>
          <button className="btn primary" disabled={pending || !can} onClick={() => setModal({
            kind: 'confirm', prestige: 'unity', titleKey: 'unity.confirm.title', bodyKey: 'unity.confirm.body', params: { n: fmt(gain, nf) }, confirmKey: 'unity.confirm.go',
            onConfirm: () => { if (game.unify().gt(0)) sfx('reforge') },
          })}>{t('unity.do')}</button>
        </div>
      </div>
      <PrestigeForecast layer="unity" />
    </div>
  )
}

function WardPanel() {
  useLocale()
  useTicker(3)
  const nf = useUI(s => s.settings.numberFormat)
  const setModal = useUI(s => s.setModal)
  const w = game.nextWardTier()
  const shell = useShellDisplay()
  if (!w) return null
  if (!shell.display?.requirements) return <div className="ward-panel panel" role="status">{t('analysis.updating')}</div>
  const reqs = shell.display.requirements
  const can = reqs.every(r => r.ok) && game.canAfford(w.cost)
  const param = (v: string | number) => (typeof v === 'number' && v >= 1e4 ? fmt(new Decimal(v), nf) : typeof v === 'string' ? t(v) : String(v))
  return (
    <SidePanel id="stars.right" title={t('ward.eyebrow')}><MobileSheet id="ward" peek={<span className="m-peek"><span className="m-peek-title">{t('ward.eyebrow')}</span>{can && <span className="chip gold">{t('ward.ready')}</span>}</span>}><div className="ward-panel panel">
      <div className="wp-head">
        <Icon name="ward" size={16} />
        <span className="eyebrow">{t('ward.eyebrow')}</span>
        <span className="spacer" />
        <Help title={t(w.nameKey)}>{t(w.descKey)}</Help>
      </div>
      <div className="wp-name serif">{t(w.nameKey)}</div>
      <div className="wp-reqs">
        {reqs.map(r => (
          <div key={r.key} className={`wp-req ${r.ok ? 'ok' : ''}`}>
            <span className="wp-req-text"><Icon name={r.ok ? 'check' : 'goal'} size={12} />{t(r.key, Object.fromEntries(Object.entries(r.params ?? {}).map(([k, v]) => [k, param(v)])))}</span>
            {!r.ok && <div className="gauge thin"><i style={{ width: `${r.progress * 100}%` }} /></div>}
          </div>
        ))}
      </div>
      <button className="btn primary wp-go" disabled={!can} onClick={() => setModal({
        kind: 'confirm', titleKey: 'ward.confirm.title', bodyKey: 'ward.confirm.body', params: { name: t(w.nameKey) }, confirmKey: 'ward.confirm.go',
        onConfirm: () => { if (game.advanceWard()) sfx('star') },
      })}>{t('ward.do')}</button>
    </div></MobileSheet></SidePanel>
  )
}

function SkyGrid({ sky }: { sky: Sky }) {
  if (sky === 'II') return <g className="st-grid">
    {[110, 190, 280].map(r => <ellipse key={r} cx={500} cy={320} rx={r * 1.4} ry={r * 0.75} />)}
    <line x1={100} y1={320} x2={900} y2={320} />
    <line x1={500} y1={70} x2={500} y2={570} />
  </g>
  if (sky === 'III') return <g className="st-grid">
    {[100, 200, 300].map(r => <path key={r} d={`M500 ${300 - r * .85}L${500 + r * 1.2} 300L500 ${300 + r * .85}L${500 - r * 1.2} 300Z`} />)}
    <line x1={140} y1={300} x2={860} y2={300} />
    <line x1={500} y1={40} x2={500} y2={560} />
  </g>
  if (sky === 'IV') return <g className="st-grid">
    <path d="M500 300C430 230 280 250 250 400S430 590 700 540S980 280 880 130S500 0 420 150" />
    <path d="M500 300C570 370 720 350 770 200S650 20 470 80S260 300 330 450" />
    {[70, 140].map(r => <circle key={r} cx={500} cy={300} r={r} />)}
  </g>
  if (sky === 'crown') {
    return (
      <g className="st-grid">
        {[80, 150, 220, 290].map(r => <circle key={r} cx={500} cy={320} r={r} />)}
        {Array.from({ length: 10 }, (_, i) => {
          const a = Math.PI / 2 + (i * Math.PI * 2) / 10
          return <line key={i} x1={500} y1={320} x2={500 + 300 * Math.cos(a)} y2={320 - 300 * Math.sin(a)} />
        })}
      </g>
    )
  }
  return (
    <g className="st-grid">
      {[120, 220, 320, 420].map(r => <circle key={r} cx={500} cy={560} r={r} />)}
      {Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI + (i * Math.PI) / 8
        return <line key={i} x1={500} y1={560} x2={500 + 470 * Math.cos(a)} y2={560 + 470 * Math.sin(a)} />
      })}
    </g>
  )
}

export function Stars() {
  const reading = useReadingZoom('panel.stars.resets')
  const panelStyle = usePanelLayout('stars')
  useLocale()
  useGameChange()
  useTicker(2)
  const nf = useUI(s => s.settings.numberFormat)
  const s = game.state
  const curves = useShellDisplay()
  const pick = useUI(s => s.starSky)
  const skies = STAR_SKIES.filter(k => game.skyOpen(k) || k === pick && isPaintSky(k))
  const work = skies.filter(k => k !== 'crown' && !isPaintSky(k))
  const sky: Sky = pick && skies.includes(pick) ? pick : work[work.length - 1] ?? 'I'
  const reduced = useUI(s => s.settings.reduceMotion)
  const music = useStarMusic(sky, game, reduced)
  const mobile = useDevice(s => s.mobile)
  const fontScale = useUI(s => s.settings.fontScale)
  const tabs = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const nav=tabs.current,active=nav?.querySelector<HTMLElement>('.tab.on')
    if(nav&&active&&mobile&&isPaintSky(sky))nav.scrollLeft=active.offsetLeft-nav.clientWidth/2+active.clientWidth/2
  },[sky,mobile,fontScale])
  const camera = useStarCamera(sky, mobile && isPaintSky(sky) ? {zoom:3,y:100} : undefined)
  const all = R.stars.all().filter(x => (x.sky ?? 'I') === sky)
  const lit = new Set(s.stars)
  const skyILit = R.stars.all().filter(x => (x.sky ?? 'I') === 'I').every(x => lit.has(x.id))
  const cur = SKY_CURRENCY[sky]
  const canLightAll = game.starsReady(sky).length > 0
  const unlit = all.filter(st => !lit.has(st.id))
  const nextTier = unlit.length > 0 && unlit.every(st => (st.tier ?? 1) > s.ward)
    ? Math.min(...unlit.map(st => st.tier ?? 1)) : undefined
  // The promotion entry follows the player to every sky (the view opens on the newest one).
  const showWard = !!game.nextWardTier() && (s.ward >= 2 || skyILit || s.life.reforges >= 2)
  return (
    <div className="view stars" data-paint-chart={isPaintSky(sky) || undefined} data-panel-layout="stars" style={panelStyle}>
      <div className="st-chart">
        <svg ref={camera.svg} viewBox={camera.viewBox} {...camera.events} preserveAspectRatio="xMidYMid meet" className={`st-svg sky-${sky}`}>
          <SkyGrid sky={sky} />
          <StarDust burst={music.burst} reduced={reduced} />
          {sky === 'I' && !showWard && (
            <g className="st-far">
              {FAR.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.6} />)}
              {[[0, 1], [1, 2], [1, 3], [0, 4], [2, 5], [3, 6]].map(([a, b], i) => <line key={i} x1={FAR[a][0]} y1={FAR[a][1]} x2={FAR[b][0]} y2={FAR[b][1]} />)}
            </g>
          )}
          {all.flatMap(st => st.requires.filter(q => all.some(a => a.id === q)).map(q => {
            const a = R.stars.must(q)
            return <line key={`${q}-${st.id}`} x1={a.x} y1={a.y} x2={st.x} y2={st.y} className={`st-link ${lit.has(q) && lit.has(st.id) ? 'on' : lit.has(q) ? 'half' : ''}`} />
          }))}
          {all.map(st => {
            const on = lit.has(st.id)
            const labels = isPaintSky(sky) ? paintLabelLines(t(st.nameKey)) : [t(st.nameKey)]
            const degree = starDegree(st.x), note = STAR_NOTES[degree]
            const activate = () => {
              if (on) music.play(st.id, degree)
              else { music.reset(); if (game.lightStar(st.id)) sfx('star') }
            }
            const ready = game.starReady(st.id)
            const cost = game.starCost(st.id)
            const afford = ready && (s.res[cur]?.gte(cost) ?? false)
            const missing = st.requires.filter(id => !lit.has(id))
            const missingResearch = s.starHistory.includes(st.id) ? [] : (st.requiresResearch ?? []).filter(id => !game.hasResearch(id))
            const conditions = !on ? [
              ...((st.tier ?? 1) > s.ward ? [t('stars.needTier', { tier: st.tier ?? 1 })] : []),
              ...(missing.length ? [t('stars.needStars', { names: missing.map(id => t(R.stars.must(id).nameKey)).join(listSeparator()) })] : []),
              ...(missingResearch.length ? [t('stars.needResearch', { names: missingResearch.map(id => t(R.research.must(id).nameKey)).join(listSeparator()) })] : []),
              ...(!(s.res[cur]?.gte(cost) ?? false) ? [t('stars.needCurrency', { name: t(`res.${cur}`) })] : []),
            ] : []
            return (
              <Tip key={st.id} content={() => <TipBody title={t(st.nameKey)} body={t(st.descKey)}
                extra={!on ? <div style={{ marginTop: 6 }}><div className="mono"><ResGlyph id={cur} size={12} /> {fmt(cost, nf)}</div>
                  {conditions.map(text => <div key={text} className="dim">{text}</div>)}
                </div> : <div className="mono">{t('stars.note', { note })}</div>} />}>
                <g role="button" tabIndex={0} aria-label={on ? `${t(st.nameKey)} · ${note}` : t(st.nameKey)} aria-disabled={!on && !afford}
                  data-note={on ? note : undefined} data-search-title={t(st.nameKey)} data-search-text={t(st.descKey)} data-guide={`star-${st.id}`} className={`st-star ${on ? 'on' : ready ? (afford ? 'ready afford' : 'ready') : 'locked'}${music.playing === st.id ? ' playing' : ''}`}
                  onClick={activate} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); activate() } }}>
                  <title>{[t(st.nameKey), ...conditions].join(' · ')}</title>
                  <circle cx={st.x} cy={st.y} r={22} className="st-hit" />
                  <circle cx={st.x} cy={st.y} r={17} className="st-focus-ring" />
                  {on && <circle cx={st.x} cy={st.y} r={11} className="st-halo" />}
                  <path d={`M${st.x},${st.y - 7} L${st.x + 1.6},${st.y - 1.6} L${st.x + 7},${st.y} L${st.x + 1.6},${st.y + 1.6} L${st.x},${st.y + 7} L${st.x - 1.6},${st.y + 1.6} L${st.x - 7},${st.y} L${st.x - 1.6},${st.y - 1.6}Z`} className="st-core" />
                  <text x={st.x} y={st.y + 24} className="st-label">{labels.map((label,i)=><tspan key={i} x={st.x} dy={i?'1.25em':0}>{label}</tspan>)}</text>
                  {!on && <text x={st.x} y={st.y + (isPaintSky(sky) ? 56 + (labels.length - 1) * 28 : 44)} className="st-cost">{fmt(cost, nf)}</text>}
                </g>
              </Tip>
            )
          })}
        </svg>
        <div className="st-camera panel" role="group" aria-label={t('stars.zoom')}>
          <button type="button" className="btn ghost icon" aria-label={t('stars.zoom.out')} title={t('stars.zoom.out')} disabled={camera.camera.zoom <= MIN_STAR_ZOOM} onClick={() => camera.zoom(1 / 1.25)}>−</button>
          <button type="button" className="btn ghost st-camera-reset mono" aria-label={t('stars.zoom.reset')} title={t('stars.zoom.help')} onClick={camera.reset}>{Math.round(camera.camera.zoom * 100)}%</button>
          <button type="button" className="btn ghost icon" aria-label={t('stars.zoom.in')} title={t('stars.zoom.in')} disabled={camera.camera.zoom >= MAX_STAR_ZOOM} onClick={() => camera.zoom(1.25)}><Icon name="plus" size={16} /></button>
        </div>
        {showWard ? <WardPanel /> : sky === 'I' && (
          <Tip content={<TipBody title={t('stars.far')} body={t(game.nextWardTier() ? 'stars.far.help' : 'stars.far.next')} />}>
            <div className="st-far-label"><span className="eyebrow">{t('stars.far')}</span></div>
          </Tip>
        )}
        <div className="st-header">
          <div className="eyebrow">{t(`stars.sky.${sky}.eyebrow`)}</div>
          <div className="st-title serif">{t(`stars.sky.${sky}`)}</div>
          <div className={`st-dust mono ${cur}`}><ResGlyph id={cur} size={16} /> {fmt(s.res[cur] ?? new Decimal(0), nf)}</div>
          <Tip content={<TipBody title={t('stars.lightAll')} body={t('stars.lightAll.help')} />}>
            <button className="btn small st-lightall" disabled={!canLightAll} onClick={() => { if (game.lightAll(sky)) sfx('buy') }}><Icon name="check" size={13} />{t('stars.lightAll')}</button>
          </Tip>
          {nextTier !== undefined && <div className="st-lock-reason dim">{t('stars.remainingTier', { tier: nextTier })}</div>}
          {skies.length > 1 && (
            <div className="st-skies" ref={tabs}>
              {skies.map(k => (
                <button key={k} className={`tab ${k === sky ? 'on' : ''}`} onClick={() => { if (k !== sky) music.reset(); useUI.setState({ starSky: k }); sfx('tap') }}>{t(`stars.sky.${k}.short`)}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="st-panels" {...reading}>
        <ReforgePanel pending={curves.pending} />
        {s.ward >= 2 && <AscendPanel pending={curves.pending} />}
        {s.ward >= 4 && <UnityPanel pending={curves.pending} />}
      </div>
    </div>
  )
}
