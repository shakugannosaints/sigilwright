import { paintStarParams } from '../../core/paint/stars'
import { useEffect, useRef, useState } from 'react'
import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { useShellDisplay } from '../shell/ShellDisplay'
import { MobileSheet } from '../kit/MobileSheet'
import { useReadingZoom } from '../kit/readingZoom'
import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import Decimal from 'break_eternity.js'
import { listSeparator, t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Help, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { ResGlyph } from '../shell/TopBar'
import { sfx } from '../audio/sfx'
import { BAL } from '../../content/economy/balance'
import type { StarSky } from '../../core/economy/types'
import { useDevice } from '../kit/device'
import { requestReforge } from '../shell/reforge'
import { curveRequirementText } from '../kit/calculations'
import { PrestigeForecast } from '../shell/PrestigeForecast'
import { logProgress } from './progress'
import { starPitch, STAR_NOTES } from './melody'
import { rememberSteamMelody } from '../steamAchievements'
import { StarDust, useStarMusic } from './StarMusic'
import { researchFlagText } from '../kit/researchRequirements'
import { MAX_STAR_ZOOM, MIN_STAR_ZOOM, useStarCamera } from './useStarCamera'
import { CHART_PAINT, DUST_CONSTELLATIONS, STAR_CHARTS, STAR_FIELD_BOUNDS, STAR_FIELD_OVERVIEW, chartForSky, fieldLabels, fieldLink, starField, type StarChart } from './field'

type Sky = StarSky
const FAR = [[880, 70], [925, 110], [905, 160], [955, 150], [940, 60], [870, 130], [980, 95]]
const paintLabelLines = (label: string): string[] => {
  const lines: string[] = []
  let current = ''
  for (const word of label.match(/[^\s-]+-?|-/g)??[]) {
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
      <Help title={t('reforge.timing')} article="stardust" section="practice">{t('reforge.timing.help')}</Help>
    </span>
  )
}

/** Phone panels scroll horizontally. Only a visible panel needs a recovery simulation. */
function PanelForecast({ layer }: { layer: 'reforge' | 'ascend' | 'unity' }) {
  const mobile = useDevice(s => s.mobile)
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const observe = mobile && typeof IntersectionObserver !== 'undefined'
  useEffect(() => {
    const panel = host.current?.parentElement
    if (!observe || !panel) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(panel)
    return () => observer.disconnect()
  }, [observe])
  return <div ref={host}>{(!observe || visible) && <PrestigeForecast layer={layer} />}</div>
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
        <Help title={t('reforge.name')} article="stardust" section="calculation">{t('reforge.help')}</Help>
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
      <PanelForecast layer="reforge" />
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
        <Help title={t('ascend.name')} article="crown" section="calculation">{t('ascend.help')}</Help>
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
      <PanelForecast layer="ascend" />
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
        <Help title={t('unity.name')} article="seal" section="calculation">{t('unity.help', { requirements })}</Help>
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
            onConfirm: () => {
              if (game.unify().gt(0)) {
                saveNow()
                sfx('reforge')
              }
            },
          })}>{t('unity.do')}</button>
        </div>
      </div>
      <PanelForecast layer="unity" />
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
  const focus = useUI(s => s.starFocus)
  const work = DUST_CONSTELLATIONS.filter(k=>game.skyOpen(k))
  const charts = STAR_CHARTS.filter(k => game.skyOpen(CHART_PAINT[k]))
  const requested = pick ? chartForSky(pick) : 'stardust'
  const chart = charts.includes(requested) ? requested : 'stardust'
  const sky:Sky=chart==='stardust'?(work.find(k=>k===pick)??work[work.length-1]??'I'):chart==='crown'?'crown':'paintSeal'
  const paintSky=CHART_PAINT[chart]
  const reduced = useUI(s => s.settings.reduceMotion)
  const music = useStarMusic(sky, game, reduced, () => {
    rememberSteamMelody(game)
    saveNow()
  })
  const mobile = useDevice(s => s.mobile)
  const fontScale = useUI(s => s.settings.fontScale)
  const tabs = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const nav=tabs.current,active=nav?.querySelector<HTMLElement>('.tab.on')
    if(nav&&active&&mobile)nav.scrollLeft=active.offsetLeft-nav.clientWidth/2+active.clientWidth/2
  },[sky,mobile,fontScale])
  const camera = useStarCamera(sky,mobile?{x:500,y:300,zoom:1.6}:STAR_FIELD_OVERVIEW,STAR_FIELD_BOUNDS)
  const all = starField(R.stars.all(),sky)
  useEffect(()=>{
    const target=focus&&all.find(s=>s.id===focus)
    if(target)camera.focus(target.x,target.y,mobile?2.5:1.3)
  },[focus,sky,mobile])
  const lit = new Set(s.stars)
  const captions=new Map(all.map(st=>[st.id,paintLabelLines(t(st.nameKey))]))
  const labelsById=fieldLabels(all.map(st=>({id:st.id,x:st.x,y:st.y,lines:captions.get(st.id)!,cost:lit.has(st.id)?undefined:fmt(game.starCost(st.id),nf)})),fontScale)
  const skyILit = R.stars.all().filter(x => (x.sky ?? 'I') === 'I').every(x => lit.has(x.id))
  const cur = chart
  const primary=all.filter(s=>!s.paint)
  const canLightAll = primary.length>0&&game.starsReady(sky).length > 0
  const unlit = primary.filter(st => !lit.has(st.id))
  const nextTier = unlit.length > 0 && unlit.every(st => (st.tier ?? 1) > s.ward)
    ? Math.min(...unlit.map(st => st.tier ?? 1)) : undefined
  // The promotion entry follows the player to every sky (the view opens on the newest one).
  const showWard = !!game.nextWardTier() && (s.ward >= 2 || skyILit || s.life.reforges >= 2)
  const selectChart=(next:StarChart)=>{music.reset();useUI.setState({starSky:next==='stardust'?work[work.length-1]??'I':next==='crown'?'crown':'paintSeal',starFocus:undefined});sfx('tap')}
  return (
    <div className="view stars" data-star-field={chart} data-panel-layout="stars" style={panelStyle}>
      <div className="st-chart">
        <div className="st-field-viewport">
        <svg ref={camera.svg} viewBox={camera.viewBox} {...camera.events} preserveAspectRatio="xMidYMid meet" className={`st-svg sky-${sky}`}>
          <g className="st-sky-dots" aria-hidden="true">
            {Array.from({length:160},(_,i)=><circle key={i} cx={-400+((i*137.507)%1800)} cy={-260+((i*i*73.19)%1180)} r={i%11===0?1.7:.8} opacity={.15+(i%5)*.09}/>)}
          </g>
          <SkyGrid sky={sky} />
          <StarDust burst={music.burst} reduced={reduced} field />
          {chart==='seal'&&<g className="st-seal-centre" aria-hidden="true"><circle cx={500} cy={320} r={165}/><circle cx={500} cy={320} r={190}/>{Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return <line key={i} x1={500+165*Math.cos(a)} y1={320+165*Math.sin(a)} x2={500+190*Math.cos(a)} y2={320+190*Math.sin(a)}/>})}<text x={500} y={325}>{t('res.seal')}</text></g>}
          {sky === 'I' && !showWard && (
            <g className="st-far">
              {FAR.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.6} />)}
              {[[0, 1], [1, 2], [1, 3], [0, 4], [2, 5], [3, 6]].map(([a, b], i) => <line key={i} x1={FAR[a][0]} y1={FAR[a][1]} x2={FAR[b][0]} y2={FAR[b][1]} />)}
            </g>
          )}
          {all.flatMap(st => st.requires.filter(q => all.some(a => a.id === q)).map(q => {
            const a = all.find(a=>a.id===q)!
            return <path key={`${q}-${st.id}`} d={fieldLink(a,st)} className={`st-link ${st.paint?'peripheral ':''}${lit.has(q) && lit.has(st.id) ? 'on' : lit.has(q) ? 'half' : ''}`} />
          }))}
          {all.map(st => {
            const on = lit.has(st.id)
            const labels = captions.get(st.id)!,label=labelsById.get(st.id)!
            const {degree,octave}=starPitch(st.x)
            const activate = () => {
              if (on) music.play(st.id, degree,octave)
              else { music.reset(); if (game.lightStar(st.id)) sfx('star') }
            }
            const ready = game.starReady(st.id)
            const cost = game.starCost(st.id)
            const afford = ready && (s.res[cur]?.gte(cost) ?? false)
            const missing = st.requires.filter(id => !lit.has(id))
            const missingResearch = s.starHistory.includes(st.id) ? [] : (st.requiresResearch ?? []).filter(id => !game.hasResearch(id))
            const missingFlags = s.starHistory.includes(st.id) ? [] : [...(st.requiresFlag ? [st.requiresFlag] : []),...(st.requiresFlags ?? [])].filter(flag => !s.flags[flag])
            const conditions = !on ? [
              ...((st.tier ?? 1) > s.ward && !(st.paint && s.starHistory.includes(st.id)) ? [t('stars.needTier', { tier: st.tier ?? 1 })] : []),
              ...(missing.length ? [t('stars.needStars', { names: missing.map(id => t(R.stars.must(id).nameKey)).join(listSeparator()) })] : []),
              ...(missingResearch.length ? [t('stars.needResearch', { names: missingResearch.map(id => t(R.research.must(id).nameKey)).join(listSeparator()) })] : []),
              ...missingFlags.map(flag => researchFlagText(flag, nf)),
              ...(!(s.res[cur]?.gte(cost) ?? false) ? [t('stars.needCurrency', { name: t(`res.${cur}`) })] : []),
            ] : []
            return (
              <Tip key={st.id} content={() => <TipBody title={t(st.nameKey)} body={t(st.descKey,paintStarParams(st.id))} target={{id:'star-reference',section:'star-'+st.id}}
                extra={!on && <div style={{ marginTop: 6 }}><div className="mono"><ResGlyph id={cur} size={12} /> {fmt(cost, nf)}</div>
                  {conditions.map(text => <div key={text} className="dim">{text}</div>)}
                </div>} />}>
                <g role="button" tabIndex={0} aria-label={t(st.nameKey)} aria-disabled={!on && !afford}
                  data-note={on ? STAR_NOTES[degree] : undefined} data-octave={on?5+octave:undefined} data-paint-star={st.paint||undefined} data-search-title={t(st.nameKey)} data-search-text={t(st.descKey,paintStarParams(st.id))} data-guide={`star-${st.id}`} className={`st-star ${on ? 'on' : ready ? (afford ? 'ready afford' : 'ready') : 'locked'}${music.playing === st.id ? ' playing' : ''}`}
                  onClick={activate} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); activate() } }}>
                  <circle cx={st.x} cy={st.y} r={30} className="st-hit" />
                  <circle cx={st.x} cy={st.y} r={17} className="st-focus-ring" />
                  {on && <circle cx={st.x} cy={st.y} r={11} className="st-halo" />}
                  <path d={`M${st.x},${st.y - 7} L${st.x + 1.6},${st.y - 1.6} L${st.x + 7},${st.y} L${st.x + 1.6},${st.y + 1.6} L${st.x},${st.y + 7} L${st.x - 1.6},${st.y + 1.6} L${st.x - 7},${st.y} L${st.x - 1.6},${st.y - 1.6}Z`} className="st-core" />
                  {label.leader&&<line x1={st.x} y1={st.y+10} x2={label.x} y2={label.y-12*fontScale} className="st-label-leader"/>}
                  <text x={label.x} y={label.y} className="st-label">{labels.map((text,i)=><tspan key={i} x={label.x} dy={i?'1.25em':0}>{text}</tspan>)}</text>
                  {!on && <text x={label.x} y={label.costY} className="st-cost">{fmt(cost, nf)}</text>}
                </g>
              </Tip>
            )
          })}
        </svg>
        <div className="st-camera" role="group" aria-label={t('stars.zoom')}>
          <Tip content={t('stars.zoom.out')}><button type="button" className="btn ghost icon" aria-label={t('stars.zoom.out')} disabled={camera.camera.zoom <= MIN_STAR_ZOOM} onClick={() => camera.zoom(1 / 1.25)}>−</button></Tip>
          <Tip content={t('stars.zoom.help')}><button type="button" className="btn ghost st-camera-reset mono" aria-label={t('stars.zoom.reset')} onClick={camera.reset}>{Math.round(camera.camera.zoom * 100)}%</button></Tip>
          <Tip content={t('stars.zoom.in')}><button type="button" className="btn ghost icon" aria-label={t('stars.zoom.in')} disabled={camera.camera.zoom >= MAX_STAR_ZOOM} onClick={() => camera.zoom(1.25)}><Icon name="plus" size={16} /></button></Tip>
          <button type="button" className="btn ghost small" data-star-overview onClick={()=>camera.focus(STAR_FIELD_OVERVIEW.x,STAR_FIELD_OVERVIEW.y,STAR_FIELD_OVERVIEW.zoom)}>{t('stars.overview')}</button>
          <button type="button" className="btn ghost small" data-star-focus-paint onClick={()=>{const p=all.find(s=>s.paint)!;camera.focus(p.x,p.y,mobile?2.5:1.3)}}>{t('coating.starLink')}</button>
          {primary.length>0&&<Tip content={<TipBody title={t('stars.lightMain')} body={t('stars.lightAll.help')} target={{ id: 'stars', section: 'wiki.stars.navigation.0' }} />}>
            <button className="btn ghost small st-lightall" disabled={!canLightAll} onClick={() => { if (game.lightAll(sky)) sfx('buy') }}><Icon name="check" size={13} />{t('stars.lightMain')}</button>
          </Tip>}
          <Tip content={t('stars.lightPaint.help')}><button className="btn ghost small st-paint-lightall" disabled={!game.starsReady(paintSky).length} onClick={()=>{if(game.lightAll(paintSky))sfx('buy')}}>{t('stars.lightPaint')}</button></Tip>
        </div>
        {showWard ? <WardPanel /> : sky === 'I' && (
          <Tip content={<TipBody title={t('stars.far')} body={t(game.nextWardTier() ? 'stars.far.help' : 'stars.far.next')} />}>
            <div className="st-far-label"><span className="eyebrow">{t('stars.far')}</span></div>
          </Tip>
        )}
        </div>
        <div className="st-header">
          <div className="st-primary-skies" role="group" aria-label={t('stars.chart.choose')}>
            {charts.map(k=><Tip key={k} content={t(`stars.chart.${k}`)}><button className={`tab ${k===chart?'on':''}`} data-star-chart={k} onClick={()=>selectChart(k)}>{t(`res.${k}`)}</button></Tip>)}
          </div>
          {chart==='stardust'&&<div className="st-skies" ref={tabs} role="group" aria-label={t('stars.constellation.choose')}>
            {work.map(k=><Tip key={k} content={t(`stars.sky.${k}`)}><button className={`tab ${k===sky?'on':''}`} aria-label={t(`stars.sky.${k}`)} data-star-constellation={k} onClick={()=>{music.reset();useUI.setState({starSky:k,starFocus:undefined});sfx('tap')}}>{k}</button></Tip>)}
          </div>}
          <Tip content={t(`res.${cur}`)}><div className={`st-dust mono ${cur}`}><ResGlyph id={cur} size={14} /> {fmt(s.res[cur] ?? new Decimal(0), nf)}</div></Tip>
          {nextTier !== undefined && <div className="st-lock-reason dim">{t('stars.remainingTier', { tier: nextTier })}</div>}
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
