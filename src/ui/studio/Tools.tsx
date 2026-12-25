import { designOptions, useDesignGroups } from '../DesignFolders'
import { useDevice } from '../kit/device'
import { createPortal } from 'react-dom'
import { openWiki } from '../codex/wikiReference'
import { useDismiss } from '../kit/useDismiss'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { R } from '../../core/registry'
import { commandAvailable } from '../kit/contentVisibility'
import { deg, rad } from '../../core/math/vec'
import { tryEvaluate } from '../../core/math/expr'
import { renameShape, updateShape } from '../../core/sigil/ops'
import { commandAt, runCommands, suggest } from '../../core/commands/parse'
import type { ParamSpec } from '../../core/sigil/defs'
import { t, useLocale } from '../../i18n'
import { game, saveNow, holdOnlineClock, isWeeklyWorkshop } from '../runtime'
import { prepareTestCode } from './testCode'
import { executeTestCode } from '../../content/testing/cheats'
import { useEditorState, useStudio } from './studioStore'
import { Icon } from '../kit/Icon'
import { Help, Tip, TipBody, useTipStore } from '../kit/Tip'
import { sfx } from '../audio/sfx'
import { curvesPath, SigilThumb } from '../sigil/render'
import { fmtRate } from '../../core/math/format'
import { numberFormat, useUI } from '../store'
import { summariesFor } from '../blueprint/librarySummaries'
import { libraryAnalysis } from '../sigil/presentation'
import { STAR_COMPOUNDS, STAR_PAIRS } from '../../content/primitives/shapes'
import { actionKey, canPlaceInTrial, editingText, runEditAction } from './actions'
import { toolbarLayout } from './toolbarLayout'
import { designRate } from './metrics'
import { PaintToolbar } from './PaintToolbar'
import type { PaintResult } from '../../core/paint/types'
import type { ShapeDef } from '../../core/sigil/types'

/** Tool groups, in rail order. A group collapses into one flyout button only when the rail runs out of height. */
const GROUPS: { id: string; members: string[] }[] = [
  { id: 'shape', members: ['circle', 'tri', 'square', 'pent', 'hex', 'itri', 'star'] },
  { id: 'line', members: ['segment', 'ray'] },
  { id: 'curve', members: ['arc', 'rose', 'cycloid', 'spiral'] },
  { id: 'nest', members: ['sub'] },
]
/** Variant choices per curve tool: `key` is the param, `label` renders a chip. */
const CURVE_VARIANTS: Record<string, { key: string; values: number[]; label: (v: number) => string }> = {
  rose: { key: 'n', values: [3, 4, 5, 6, 8, 10, 12], label: v => `${v}` },
  cycloid: { key: 'n', values: [3, 4, 5, 6, 8, 10, 12], label: v => `${v}` },
  spiral: { key: 'q', values: [4, 6, 8, 10], label: v => `${v / 4}` },
}
const stars = [
  ...STAR_PAIRS.map(([n, k]) => ({ n, k, part: undefined })),
  ...STAR_COMPOUNDS,
].sort((a, b) => a.n - b.n || a.k - b.k)
/** A remembered choice can be unavailable after switching saves or entering a trial.
 * The badge, keyboard, preview and actual stroke must all use the same choice. */
export function starVariants(st: Pick<ReturnType<typeof useEditorState>, 'trial' | 'guideMode' | 'doc' | 'starVariant'>) {
  const list = stars.filter(v => !v.part || game.isUnlocked('prim', v.part) &&
    canPlaceInTrial(st.doc, st.trial, v.part, st.guideMode ? 0 : 2))
  const index = Math.max(0, list.findIndex(v => v.n === st.starVariant.n && v.k === st.starVariant.k))
  return { list, index, current: list[index] }
}
export function cycleToolVariant(direction: number) {
  const st = useStudio.getState(), tool = st.tool
  const next = (index: number, length: number) => (Math.max(0, index) + direction + length) % length
  if (tool === 'star') {
    const { list, index } = starVariants(st)
    const { n, k } = list[next(index, list.length)]
    st.set({ starVariant: { n, k } })
  } else if (CURVE_VARIANTS[tool]) {
    const { key, values } = CURVE_VARIANTS[tool], current = st.curveVariant[tool] ?? {}
    st.set({ curveVariant: { ...st.curveVariant, [tool]: { ...current, [key]: values[next(values.indexOf(current[key]), values.length)] } } })
  } else if (tool === 'sub') {
    const list = embeddable(st.designId)
    if (list.length) st.set({ subDid: list[next(list.findIndex(v => v.did === st.subDid), list.length)].did })
  }
}
const SYM = [1, 2, 3, 4, 6, 8]

/** Last tool used in each group: the collapsed button shows it. */
const lastInGroup: Record<string, string> = {}
type Prim = NonNullable<ReturnType<typeof R.primitives.get>>
const hasVariants = (id: string) => id === 'star' || id === 'sub' || !!CURVE_VARIANTS[id]

function VariantBadge({ id }: { id: string }) {
  const st = useEditorState()
  if (id === 'star') {
    const { n, k } = starVariants(st).current
    return <span className="tool-badge mono">{n}/{k}</span>
  }
  if (id === 'sub') {
    const target = subarrayTarget(st.subDid, st.designId)
    return target ? <span className="tool-badge mono">#{target.did}</span> : null
  }
  const cv = CURVE_VARIANTS[id]
  if (!cv) return null
  return <span className="tool-badge mono">{cv.label(st.curveVariant[id]?.[cv.key] ?? 0)}{id === 'spiral' && (st.curveVariant.spiral?.w === -1 ? '↺' : '↻')}</span>
}

function VariantPicker({ id, inline, onPick }: { id: string; inline?: boolean; onPick: () => void }) {
  const st = useEditorState()
  if (id === 'star') {
    const { list, index } = starVariants(st)
    const star = R.primitives.must('star')
    return (
      <div className={`star-options ${inline ? 'tool-pop-row' : 'tool-pop panel'}`}>
        {list.map(({ n, k, part }, i) => {
          const { curves } = star.geom({ cx: 0, cy: 0, R: 12, rot: -Math.PI / 2, n, k })
          const label = `{${n}/${k}}`
          return <Tip key={label} content={part ? `${label} · ${t(R.primitives.must(part).nameKey)} ×2` : undefined}>
            <button className={`tool-var mono ${i === index ? 'on' : ''}`} aria-pressed={i === index}
              onClick={() => { st.set({ starVariant: { n, k }, tool: 'star' }); onPick(); sfx('tap') }}>
              <svg aria-hidden="true" viewBox="-14 -14 28 28" width="32" height="32" fill="none" stroke="currentColor"><path d={curvesPath(curves)} /></svg>
              {label}
            </button>
          </Tip>
        })}
      </div>
    )
  }
  if (id === 'sub') return <SubPicker inline={inline} onPick={onPick} />
  if (CURVE_VARIANTS[id]) return <CurvePicker prim={id} inline={inline} onPick={onPick} />
  return null
}

function toolTip(p: Prim) {
  return <>{t(p.nameKey)} {p.hotkey && <span className="kbd">{p.hotkey}</span>}</>
}

function PrimitiveTip({ primitive, facts }: { primitive: Prim; facts?: string }) {
  const command = R.commands.must(`cmd.${primitive.id}`)
  return <TipBody title={toolTip(primitive)} body={t(command.descKey)} facts={facts}
    target={{ id: 'console-reference', section: command.id }} />
}

export function Toolbar({paint}:{paint?:PaintResult}={}) {
  const painting=useStudio(s=>s.tool==='paint')
  return painting?<PaintToolbar result={paint}/>:<DrawingToolbar/>
}
function DrawingToolbar() {
  useLocale()
  const st = useEditorState()
  const [pop, setPop] = useState<null | string>(null)
  const popDis = useDismiss(pop !== null, () => setPop(null), null)
  // A previous tool's hover tip may still cover the newly opened choices. Keep pinned tips.
  useLayoutEffect(() => { if (pop) useTipStore.getState().hide() }, [pop])
  const [stage, setStage] = useState({ w: 10000, h: 10000 })
  const scale = useUI(s => s.settings.uiScale)
  const fontScale = useUI(s => s.settings.fontScale)
  // Desktop: a vertical rail along the left edge. Phone: rows along the bottom edge.
  const mobile = useDevice(d => d.mobile)
  const avail = mobile ? stage.w - 16 : (stage.h - 28) / scale
  const ref = popDis.ref
  useEffect(() => {
    const stage = ref.current?.closest<HTMLElement>('.studio-stage')
    if (!stage) return
    const ro = new ResizeObserver(() => setStage({ w: stage.clientWidth, h: stage.clientHeight }))
    ro.observe(stage)
    return () => ro.disconnect()
  }, [])
  const unlocked = (id: string) => { const p = R.primitives.get(id); return p && game.isUnlocked('prim', p.id) ? p : undefined }
  const groups = GROUPS.map(g => ({ id: g.id, prims: g.members.map(unlocked).filter(Boolean) as Prim[] })).filter(g => g.prims.length)
  for (const g of groups) if (g.prims.some(p => p.id === st.tool)) lastInGroup[g.id] = st.tool
  const symOn = game.isUnlocked('tool', 'symbrush')
  const paintOn = game.isUnlocked('tool', 'paint')
  const { lanes, collapsed } = toolbarLayout(groups.map(g => ({ id: g.id, count: g.prims.length })), 2 + Number(paintOn), 4 + Number(symOn), avail, mobile)
  // Flyouts open beyond the complete rail, then fit the current canvas bounds.
  useLayoutEffect(() => {
    const rail = ref.current
    if (!rail || mobile) return
    const zoom = scale
    const target = rail.querySelector<HTMLElement>('.sub-tool-target')
    if (target) target.style.left = `${(rail.getBoundingClientRect().right - target.parentElement!.getBoundingClientRect().left) / zoom + 8}px`
    if (lanes === 1) return
    const bounds = rail.closest<HTMLElement>('.studio-stage')!.getBoundingClientRect()
    rail.closest<HTMLElement>('.studio-stage')?.style.setProperty('--tool-rail-width', `${rail.getBoundingClientRect().width / zoom}px`)
    for (const popup of rail.querySelectorAll<HTMLElement>('.tool-pop')) {
      const anchor = popup.parentElement!
      popup.style.setProperty('--tool-pop-left', `${(rail.getBoundingClientRect().right - anchor.getBoundingClientRect().left) / zoom + 8}px`)
      if (popup.classList.contains('sub-pick')) continue
      popup.style.maxWidth = `${Math.max(80, (bounds.width - 16) / zoom)}px`
      popup.style.maxHeight = `${Math.max(60, (bounds.height - 16) / zoom)}px`
      popup.style.translate = 'none'
      const box = popup.getBoundingClientRect()
      const x = Math.max(bounds.left + 8, Math.min(box.left, bounds.right - box.width - 8))
      const y = Math.max(bounds.top + 8, Math.min(box.top, bounds.bottom - box.height - 8))
      popup.style.translate = `${(x - box.left) / zoom}px ${(y - box.top) / zoom}px`
    }
  }, [pop, st.tool, lanes, mobile, scale, fontScale, stage.w, stage.h])
  const pick = (tool: string) => { st.setTool(tool); setPop(null); sfx('tap') }
  // Name + hotkey of the active tool, shown briefly beside its button after each change.
  const [now, setNow] = useState<{ top: number; n: number } | null>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const root = ref.current
    const btn = root?.querySelector<HTMLElement>('.tool.on[data-tool]:not([data-tool="guide"]):not([data-tool="guide-visibility"]):not([data-tool="snap"]):not([data-tool="symbrush"])')
    if (!root || !btn) return
    const top = (btn.getBoundingClientRect().top - root.getBoundingClientRect().top) / (mobile ? 1 : scale)
    setNow({ top: top / scale, n: Date.now() })
    const id = setTimeout(() => setNow(null), 2000)
    return () => clearTimeout(id)
  }, [st.tool, scale])
  const nowPrim = R.primitives.get(st.tool)
  const subTargetLabel = (popup: string) => {
    if (st.tool !== 'sub' || pop) return null
    const target = subarrayTarget(st.subDid, st.designId)
    return <Tip content={target ? subarrayLabel(target.did, st.designId, st.name) : undefined}><button className="sub-tool-target panel"
      aria-label={`${t('studio.sub.choose')}${target ? `: ${subarrayLabel(target.did, st.designId, st.name)}` : ''}`} onClick={() => setPop(popup)}>
      <span className="dim">{t('studio.sub.target')}</span>
      <span className="sub-tool-name">{target ? target.id === st.designId ? st.name : target.name : t('studio.sub.choose')}</span>
      {target && <span className="dim">#{target.did}</span>}
      {target?.id === st.designId && <span className="sub-self-badge">{t('studio.sub.self')}</span>}
      <Icon name="chevronDown" size={12} />
    </button></Tip>
  }
  const flatTool = (p: Prim) => (
    <div key={p.id} className="tool-wrap">
      <Tip content={<PrimitiveTip primitive={p} />} label={t(p.nameKey)}>
        <button data-tool={p.id} data-guide={`tool-${p.id}`} className={`tool ${st.tool === p.id ? 'on' : ''}`} onClick={() => { pick(p.id); if (hasVariants(p.id)) setPop(pop === p.id ? null : p.id) }}>
          <Icon name={p.icon} />
          <VariantBadge id={p.id} />
        </button>
      </Tip>
      {p.id === 'sub' && subTargetLabel(p.id)}
      {pop === p.id && <VariantPicker id={p.id} onPick={() => setPop(null)} />}
    </div>
  )
  const groupTool = (g: { id: string; prims: Prim[] }) => {
    const cur = g.prims.find(p => p.id === (lastInGroup[g.id] ?? '')) ?? g.prims[0]
    const active = g.prims.some(p => p.id === st.tool)
    const open = pop === `g:${g.id}`
    return (
      <div key={g.id} className="tool-wrap">
        <Tip content={<PrimitiveTip primitive={cur} facts={t('studio.tool.group', { n: g.prims.length })} />} label={t(cur.nameKey)}>
          <button data-tool={`group-${g.id}`} data-guide={`tool-${cur.id}`} className={`tool group ${active ? 'on' : ''}`} aria-expanded={open}
            onClick={() => { if (!active) pick(cur.id); setPop(open ? null : `g:${g.id}`) }}>
            <Icon name={cur.icon} />
            <VariantBadge id={cur.id} />
            <i className="tool-more" />
          </button>
        </Tip>
        {cur.id === 'sub' && subTargetLabel(`g:${g.id}`)}
        {open && (
          <div className="tool-pop panel tool-group-pop">
            <div className="tool-pop-row">
              {g.prims.map(p => (
                <Tip key={p.id} content={<PrimitiveTip primitive={p} />} label={t(p.nameKey)}>
                  <button data-tool={p.id} className={`tool ${st.tool === p.id ? 'on' : ''}`} onClick={() => { pick(p.id); setPop(hasVariants(p.id) ? `g:${g.id}` : null) }}>
                    <Icon name={p.icon} />
                    <VariantBadge id={p.id} />
                  </button>
                </Tip>
              ))}
            </div>
            {hasVariants(st.tool) && g.prims.some(p => p.id === st.tool) && <VariantPicker id={st.tool} inline onPick={() => setPop(null)} />}
          </div>
        )}
      </div>
    )
  }
  return (
    <div ref={ref} className={`studio-tools panel ${lanes > 1 ? 'two-columns' : ''}`} style={{ '--tool-lanes': lanes } as CSSProperties} data-guide="toolbar" onPointerEnter={popDis.onPointerEnter} onPointerLeave={popDis.onPointerLeave}>
      {now && !pop && st.tool !== 'sub' && (
        <div key={now.n} className="tool-now" style={{ top: now.top }}>
          {nowPrim ? toolTip(nowPrim) : st.tool === 'rotate' ? t('studio.tool.rotate') : <>{t('studio.tool.select')} <span className="kbd">V</span></>}
        </div>
      )}
      <Tip content={<>{t('studio.tool.select')} <span className="kbd">V</span> · {t('studio.selection.modes')}</>}>
        <button data-tool="select" data-guide="tool-select" className={`tool ${st.tool === 'select' ? 'on' : ''}`} onClick={() => pick('select')}><Icon name="select" /></button>
      </Tip>
      <Tip content={t('studio.tool.rotate')}>
        <button data-tool="rotate" className={`tool ${st.tool === 'rotate' ? 'on' : ''}`} onClick={() => pick('rotate')}><Icon name="rotate" /></button>
      </Tip>
      {paintOn && <Tip content={t('paint.editor.enter')}><button data-tool="paint" aria-label={t('paint.editor.enter')} className="tool" onClick={()=>pick('paint')}><Icon name="bucket"/></button></Tip>}
      <span className="tool-sep" />
      {groups.map(g => (collapsed.has(g.id) ? groupTool(g) : g.prims.map(flatTool)))}
      <span className="tool-sep" />
      {symOn && (
        <div className="tool-wrap">
          <Tip content={<TipBody title={t('studio.tool.symbrush')} body={t('studio.tool.symbrush.help')} />}>
            <button data-tool="symbrush" className={`tool ${st.symN > 1 ? 'on' : ''}`} onClick={() => setPop(pop === 'sym' ? null : 'sym')}>
              <Icon name="symbrush" />
              {st.symN > 1 && <span className="tool-badge mono">×{st.symN}</span>}
            </button>
          </Tip>
          {pop === 'sym' && (
            <div className="tool-pop panel">
              {SYM.map(n => (
                <button key={n} className={`tool-var mono ${st.symN === n ? 'on' : ''}`} onClick={() => { st.set({ symN: n }); setPop(null); sfx('tap') }}>{n === 1 ? '1' : `×${n}`}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <Tip content={<TipBody title={`${t('studio.tool.guideMode')} · ${actionKey('guideMode')}`} body={t('studio.tool.guideMode.help')} target={{ id: 'console-transform', section: 'pivot' }} />}>
        <button data-tool="guide" className={`tool ${st.guideMode ? 'on ley' : ''}`} onClick={() => runEditAction('guideMode')}><Icon name="guide" /></button>
      </Tip>
      <Tip content={<TipBody title={t(st.showGuides ? 'studio.tool.hideGuides' : 'studio.tool.showGuides')} body={t('studio.tool.guideVisibility.help')} />}>
        <button data-tool="guide-visibility" className={`tool ${st.showGuides ? 'on' : ''}`} aria-label={t(st.showGuides ? 'studio.tool.hideGuides' : 'studio.tool.showGuides')}
          aria-pressed={st.showGuides} onClick={() => st.setGuideVisibility(!st.showGuides)}><Icon name={st.showGuides ? 'eye' : 'eyeOff'} /></button>
      </Tip>
      <Tip content={<>{t('studio.tool.clearGuides')} <span className="kbd">{actionKey('clearGuides')}</span></>}>
        <button data-tool="clear-guides" className="tool" disabled={!st.doc.shapes.some(s => s.guide)} onClick={() => runEditAction('clearGuides')}><Icon name="trash" /></button>
      </Tip>
      <Tip content={<TipBody title={`${t('studio.tool.snap')} · ${actionKey('snap')}`} body={t('studio.tool.snap.help')} target={{ id: 'geometry', section: 'precision' }} />}>
        <button data-tool="snap" className={`tool ${st.snap ? 'on' : ''}`} aria-pressed={st.snap} onClick={() => runEditAction('snap')}><Icon name="snap" /></button>
      </Tip>
    </div>
  )
}

function CurvePicker({ prim, inline, onPick }: { prim: string; inline?: boolean; onPick: () => void }) {
  useLocale()
  const st = useEditorState()
  const spec = CURVE_VARIANTS[prim]
  const cur = st.curveVariant[prim] ?? {}
  const setV = (patch: Record<string, number>, close: boolean) => {
    st.set({ curveVariant: { ...st.curveVariant, [prim]: { ...cur, ...patch } }, tool: prim })
    if (close) onPick()
    sfx('tap')
  }
  return (
    <div className={inline ? 'tool-pop-row' : 'tool-pop panel'}>
      {spec.values.map(v => (
        <button key={v} className={`tool-var mono ${cur[spec.key] === v ? 'on' : ''}`} onClick={() => setV({ [spec.key]: v }, prim !== 'spiral')}>{spec.label(v)}</button>
      ))}
      {prim === 'spiral' && (
        <Tip content={t('studio.spiral.wind')}>
          <button className="tool-var mono" onClick={() => setV({ w: cur.w === -1 ? 1 : -1 }, false)}>{cur.w === -1 ? '↺' : '↻'}</button>
        </Tip>
      )}
    </div>
  )
}

function subAnalysis(id: string, context = game.geometryContextKey()) {
  const summary = summariesFor(game).current(game, id, context)
  if (summary) return summary
  // Saving adopts the solved draft immediately; the background library row may
  // arrive later. Reuse only a current saved result, never solve from a picker.
  const saved = game.peekAnalysis(id)
  return saved ? libraryAnalysis(saved) : undefined
}

/** Saved generator designs that can be embedded in the design being edited. */
export function embeddable(selfId?: string): { id: string; did: number; name: string }[] {
  const context = game.geometryContextKey()
  return game.state.designOrder
    .filter(id => game.state.designs[id] && (id !== selfId || game.stats.get('sub.cycles') >= 1) && (subAnalysis(id, context)?.kind === 'generator' || useUI.getState().settings.sigilPreviews === false && !subAnalysis(id, context)))
    .map(id => ({ id, did: Number(id.slice(1)), name: game.state.designs[id].name }))
}

/** The label and placement preview must describe the same fallback target. */
export function subarrayTarget(did: number, selfId?: string) {
  const list = embeddable(selfId)
  return list.find(d => d.did === did) ?? list[0]
}

function subarrayLabel(did: number, selfId?: string, currentName?: string) {
  const id = `d${did}`, design = game.state.designs[id]
  const name = id === selfId ? currentName || design?.name : design?.name
  return `${name || t('studio.sub.missing')} · ${t('studio.sub.designId', { n: did })}${id === selfId ? ` · ${t('studio.sub.current')}` : ''}`
}

/** A picker reads completed delivery only; never run a solver while rendering it. */
export function subarrayRate(id: string) {
  const a = subAnalysis(id)
  return a?.economy ? designRate(a, game) : undefined
}

function SubPicker({ inline, onPick }: { inline?: boolean; onPick: () => void }) {
  useLocale()
  const st = useEditorState()
  const list = embeddable(st.designId)
  const selected = subarrayTarget(st.subDid, st.designId)
  const renderGroups = useDesignGroups(selected?.id)
  const self = list.find(d => d.id === st.designId)
  const selfUnavailable = !st.designId ? 'studio.sub.selfSave' : game.stats.get('sub.cycles') < 1 ? 'studio.sub.selfLocked' : !self ? 'studio.sub.selfGenerator' : undefined
  const rows = self ? [self, ...list.filter(d => d !== self)] : list
  const ref = useRef<HTMLDivElement>(null)
  const mobile = useDevice(d => d.mobile)
  const scale = useUI(s => s.settings.uiScale)
  useLayoutEffect(() => {
    const pop = ref.current
    const stage = pop?.closest<HTMLElement>('.studio-stage')
    const rail = pop?.closest<HTMLElement>('.studio-tools')
    const anchor = pop?.parentElement
    if (inline || !pop || !stage || !rail || !anchor) return
    const viewport = window.visualViewport
    const place = () => {
      const bounds = stage.getBoundingClientRect()
      const railBounds = rail.getBoundingClientRect()
      // Rects use screen pixels; popup offsets and sizes use the rail's CSS zoom.
      const zoom = mobile ? 1 : scale
      const left = Math.max(bounds.left, viewport?.offsetLeft ?? 0) + 8
      const right = Math.min(bounds.right, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)) - 8
      const top = Math.max(bounds.top, viewport?.offsetTop ?? 0) + 8
      const bottom = Math.min(bounds.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight), mobile ? railBounds.top - 6 : Infinity) - 8
      if (right <= left || bottom <= top) return
      pop.style.maxHeight = `${Math.min(320, (bottom - top) / zoom)}px`
      pop.style.maxWidth = `${(right - left) / zoom}px`
      pop.style.minWidth = `${Math.min(220, (right - left) / zoom)}px`
      // Use a single origin: clamping a bottom-anchored list changes its position
      // again on short viewports. Place it explicitly above the mobile rail.
      pop.style.bottom = 'auto'
      pop.style.transform = 'none'
      pop.style.translate = 'none'
      const box = pop.getBoundingClientRect()
      const trigger = anchor.getBoundingClientRect()
      const preferredTop = mobile ? railBounds.top - box.height - 14 : (trigger.top + trigger.bottom - box.height) / 2
      const y = Math.max(top, Math.min(preferredTop, bottom - box.height))
      const x = Math.max(left, Math.min(mobile ? (railBounds.left + railBounds.right - box.width) / 2 : trigger.right + 8, right - box.width))
      const parent = pop.offsetParent, origin = parent?.getBoundingClientRect() ?? bounds
      pop.style.left = `${(x - origin.left) / zoom - (parent?.clientLeft ?? 0)}px`
      pop.style.top = `${(y - origin.top) / zoom - (parent?.clientTop ?? 0)}px`
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(stage)
    ro.observe(rail)
    ro.observe(pop)
    window.addEventListener('resize', place)
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', place)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
  }, [inline, list.length, mobile, scale])
  return (
    <div ref={ref} className={inline ? 'tool-pop-row sub-pick' : 'tool-pop panel sub-pick'}>
      <div className="sub-pick-heading">
        <strong>{t('studio.sub.choose')}</strong>
        <span className="dim">{t('studio.sub.editing', { name: st.name })}</span>
      </div>
      {selfUnavailable && <div className="sub-pick-unavailable">
        <span>{t('studio.sub.current')}</span><span className="dim">{t(selfUnavailable)}</span>
      </div>}
      {rows.length === 0 && <span className="sub-pick-empty dim">{t(useUI.getState().settings.sigilPreviews !== false && summariesFor(game).pending(game).length ? 'analysis.updating' : 'studio.sub.empty')}</span>}
      {renderGroups(rows, d => {
        const a = subAnalysis(d.id)
        const rate = subarrayRate(d.id)
        return (
          <Tip key={d.id} content={subarrayLabel(d.did, st.designId, st.name)}>
            <button className={`sub-pick-row ${selected?.did === d.did ? 'on' : ''}`} aria-pressed={selected?.did === d.did}
              onClick={() => { st.set({ subDid: d.did, tool: 'sub' }); onPick(); sfx('tap') }}>
              <SigilThumb doc={game.state.designs[d.id].doc} analysis={a} size={30} />
              <span className="sub-pick-info">
                <span className="sub-pick-name">{d.id === st.designId ? st.name : d.name}</span>
                <span className="sub-pick-meta">
                  <span>{t('studio.sub.designId', { n: d.did })}</span>
                  {d.id === st.designId && <span className="sub-self-badge">{t('studio.sub.current')}</span>}
                  <span className="sub-pick-rate mono">{rate ? fmtRate(rate, numberFormat()) : t(a ? 'studio.sub.ratePending' : 'studio.solve.unresolved')}</span>
                </span>
              </span>
            </button>
          </Tip>
        )
      }, true)}
    </div>
  )
}

function SubReferenceField({ shape }: { shape: ShapeDef }) {
  const st = useEditorState(), [replaceAll, setReplaceAll] = useState(false)
  const fieldId = useId()
  const list = embeddable(st.designId), self = list.find(d => d.id === st.designId)
  const rows = self ? [self, ...list.filter(d => d !== self)] : list
  const matching = st.doc.shapes.filter(s => s.prim === 'sub' && s.p.did === shape.p.did).length
  const targetName = `d${shape.p.did}` === st.designId ? st.name : game.state.designs[`d${shape.p.did}`]?.name ?? t('studio.sub.missing')
  return <div className="prop-sub-reference wide">
    <div className="prop-field prop-sub-target">
      <div className="prop-sub-caption">
        <label htmlFor={fieldId} className="prop-key">{t('studio.sub.target')}</label>
        <Help title={t('studio.sub.target')} article="sub-transfer" section="references">{t('studio.sub.target.help')}</Help>
      </div>
      <select id={fieldId} className="field" value={shape.p.did} onChange={e => {
        const did = Number(e.target.value)
        if (!rows.some(d => d.did === did)) return
        st.commit(replaceAll ? { ...st.doc, shapes: st.doc.shapes.map(s => s.prim === 'sub' && s.p.did === shape.p.did ? { ...s, p: { ...s.p, did } } : s) }
          : updateShape(st.doc, shape.id, { ...shape.p, did }), st.selection)
        setReplaceAll(false)
      }}>
        {!list.some(d => d.did === shape.p.did) && <option value={shape.p.did} disabled>{subarrayLabel(shape.p.did, st.designId, st.name)}</option>}
        {designOptions(rows.map(d => d.id), id => {
          const did = Number(id.slice(1))
          return <option key={id} value={did}>{subarrayLabel(did, st.designId, st.name)}</option>
        })}
      </select>
    </div>
    <div className="sub-reference-relation" aria-label={t('studio.sub.relation')}>
      <span>{st.name}{st.designId && <span className="dim"> · {t('studio.sub.designId', { n: Number(st.designId.slice(1)) })}</span>}</span>
      <span aria-hidden="true">→</span><span>{subarrayLabel(shape.p.did, st.designId, st.name)}</span>
    </div>
    {`d${shape.p.did}` !== st.designId && !game.state.designs[`d${shape.p.did}`] &&
      <p className="warn wide" role="status">{t('studio.sub.missing.help')}</p>}
    {game.hasResearch('r.sub.depth2') && matching > 1 && <label className="sub-reference-all">
      <input type="checkbox" checked={replaceAll} onChange={e => setReplaceAll(e.target.checked)} />
      <span>{t('studio.sub.replaceAll', { n: matching, name: targetName })}</span>
    </label>}
  </div>
}

function NumField({ spec, value, onCommit }: { spec: ParamSpec; value: number; onCommit: (v: number) => void }) {
  useLocale()
  const shown = spec.kind === 'angle' ? deg(value) : value
  const fmtV = (x: number) => (spec.kind === 'int' ? String(Math.round(x)) : String(Number(x.toPrecision(12))))
  const [text, setText] = useState(fmtV(shown))
  const [bad, setBad] = useState(false)
  const focused = useRef(false)
  const edited = useRef(false)
  useEffect(() => { if (!focused.current) setText(fmtV(shown)) }, [shown])
  const commit = () => {
    if (!edited.current) return
    const v = tryEvaluate(text)
    if (v === undefined || !Number.isFinite(v)) { setBad(true); return }
    setBad(false)
    edited.current = false
    onCommit(spec.kind === 'angle' ? rad(v) : spec.kind === 'int' ? Math.round(v) : v)
  }
  return (
    <label className="prop-field">
      <span className="prop-key mono">{t(`param.${spec.key}`)}</span>
      <input className={`field ${bad ? 'bad' : ''}`} value={text} spellCheck={false}
        onFocus={() => { focused.current = true; edited.current = false }} onBlur={() => { focused.current = false; commit() }}
        onChange={e => { edited.current = true; setText(e.target.value); setBad(false) }}
        onKeyDown={e => { if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur() } if (e.key === 'Escape') { edited.current = false; setText(fmtV(shown)); setBad(false); (e.target as HTMLInputElement).blur() } e.stopPropagation() }} />
      {spec.kind === 'angle' && <span className="prop-unit">°</span>}
    </label>
  )
}

function ShapeNameField({ value, placeholder, onCommit }: { value: string; placeholder: string; onCommit: (name: string) => void }) {
  useLocale()
  const [text, setText] = useState(value), edited = useRef(false)
  useEffect(() => { setText(value); edited.current = false }, [value])
  const commit = () => { if (edited.current) { edited.current = false; onCommit(text) } }
  return <label className="prop-field wide shape-name-field"><span className="prop-key">{t('studio.shape.name')}</span>
    <input className="field" value={text} maxLength={64} placeholder={placeholder} aria-label={t('studio.shape.name')} onChange={e => { edited.current = true; setText(e.target.value) }} onBlur={commit}
      onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { commit(); e.currentTarget.blur() }
        if (e.key === 'Escape') { edited.current = false; setText(value); e.currentTarget.blur() } e.stopPropagation() }} />
  </label>
}

function PropsWindow({children}:{children:ReactNode}) {
  const host=useRef<HTMLDivElement>(null),moved=useRef(false)
  const [position,setPosition]=useState<{x:number;y:number;maxHeight?:number}>()
  const drag=useRef<{x:number;y:number;left:number;top:number;scale:number;before?:{x:number;y:number}}>(undefined)
  const mobile=useDevice(s=>s.mobile),scale=useUI(s=>s.settings.uiScale)
  const locate=(next?:{x:number;y:number})=>{
    const el=host.current,stage=el?.closest<HTMLElement>('.studio-stage');if(!el||!stage)return
    const box=el.getBoundingClientRect(),bounds=stage.getBoundingClientRect(),zoom=box.width/el.offsetWidth||1
    const rail=stage.querySelector<HTMLElement>('[data-panel="studio.left"]')?.getBoundingClientRect()
    const toolbar=stage.querySelector(mobile?'.action-bar':'.studio-tools')?.getBoundingClientRect()
    const tools=stage.querySelector('.studio-tools')?.getBoundingClientRect()
    const viewport=window.visualViewport
    const bottom=Math.min(bounds.bottom,(viewport?.offsetTop??0)+(viewport?.height??window.innerHeight),tools&&tools.width>bounds.width*.4?tools.top:Infinity)
    const maxHeight=mobile?Math.max(60,(bottom-(toolbar?.bottom??bounds.top+50))/zoom-20):undefined
    const value=next??{x:mobile?6:((rail?.right??bounds.left)-bounds.left)/zoom+12,y:mobile?((toolbar?.bottom??bounds.top+50)-bounds.top)/zoom+10:(bounds.height-box.height)/zoom-64}
    const x=Math.max(6,Math.min(value.x,(bounds.width-box.width)/zoom-6)),y=Math.max(6,Math.min(value.y,(bottom-bounds.top-Math.min(box.height,maxHeight??box.height))/zoom-6))
    setPosition(old=>old?.x===x&&old.y===y&&old.maxHeight===maxHeight?old:{x,y,maxHeight})
  }
  useLayoutEffect(()=>{
    const el=host.current,stage=el?.closest<HTMLElement>('.studio-stage');if(!el||!stage)return
    const fit=()=>{if(!moved.current)locate();else{const box=el.getBoundingClientRect(),bounds=stage.getBoundingClientRect(),zoom=box.width/el.offsetWidth||1;locate({x:(box.left-bounds.left)/zoom,y:(box.top-bounds.top)/zoom})}}
    const observer=new ResizeObserver(fit);observer.observe(stage);observer.observe(el)
    const rail=stage.querySelector('[data-panel="studio.left"]');if(rail)observer.observe(rail)
    const watchTools=()=>{for(const toolbar of stage.querySelectorAll(mobile?'.action-bar,.studio-tools':'.studio-tools'))observer.observe(toolbar)}
    watchTools()
    // The action bar mounts only after a selection exists; boundary paint controls mount earlier.
    const children=new MutationObserver(()=>{watchTools();fit()});children.observe(stage,{childList:true})
    window.visualViewport?.addEventListener('resize',fit);window.visualViewport?.addEventListener('scroll',fit)
    fit();return()=>{observer.disconnect();children.disconnect();window.visualViewport?.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('scroll',fit)}
  },[mobile,scale])
  const finish=(cancel=false)=>{const state=drag.current;drag.current=undefined;if(cancel&&state){moved.current=!!state.before;locate(state.before)}}
  return <div ref={host} className="studio-props panel" style={position?{left:position.x,top:position.y,maxHeight:position.maxHeight,bottom:'auto',right:'auto'}:undefined}>
    <Tip content={t('studio.props.move')}>
      <button type="button" className="props-drag-handle" aria-label={t('studio.props.move')} onDoubleClick={()=>{moved.current=false;locate()}}
        onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();e.stopPropagation();if(e.key==='Home'){moved.current=false;locate();return}moved.current=true;const step=e.shiftKey?24:8;locate({x:(position?.x??6)+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:(position?.y??6)+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)})}}
        onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const box=host.current!.getBoundingClientRect(),bounds=host.current!.closest('.studio-stage')!.getBoundingClientRect(),zoom=box.width/host.current!.offsetWidth||1;drag.current={x:e.clientX,y:e.clientY,left:(box.left-bounds.left)/zoom,top:(box.top-bounds.top)/zoom,scale:zoom,before:moved.current?position:undefined};e.currentTarget.setPointerCapture(e.pointerId)}}
        onPointerMove={e=>{const d=drag.current;if(!d)return;e.preventDefault();e.stopPropagation();moved.current=true;locate({x:d.left+(e.clientX-d.x)/d.scale,y:d.top+(e.clientY-d.y)/d.scale})}}
        onPointerUp={()=>finish()} onPointerCancel={()=>finish(true)} onLostPointerCapture={()=>finish()}>
        <Icon name="move" size={13}/><span>{t('studio.props')}</span><span className="props-grip" aria-hidden>⠿</span>
      </button>
    </Tip>
    {children}
  </div>
}

export function PropsPanel() {
  useLocale()
  const st = useEditorState()
  if (st.selection.length !== 1) return null
  const s = st.doc.shapes.find(x => x.id === st.selection[0])
  if (!s) return null
  const def = R.primitives.must(s.prim)
  const bindName = s.bind ? R.constructs.get(s.bind.construct)?.nameKey : undefined
  const src = s.bind ? st.doc.shapes.find(x => x.id === s.bind!.source) : undefined
  return (
    <PropsWindow>
      <div className="props-head">
        <Icon name={def.icon} size={15} />
        <span className="serif">{s.name || t(def.nameKey)}</span>
        <span className="mono faint">#{s.seq}</span>
        <span className="spacer" />
        <Help title={t('studio.props')}>{t('studio.props.help')}</Help>
      </div>
      <div className="props-grid">
        <ShapeNameField key={s.id} value={s.name ?? ''} placeholder={`${t(def.nameKey)} #${s.seq}`} onCommit={name => {
          const current = useStudio.getState()
          if (current.savedDoc === st.savedDoc) current.commit(renameShape(current.doc, s.id, name), current.selection)
        }} />
        {def.params.map(spec => (s.prim === 'sub' && spec.key === 'did' ? (
          <SubReferenceField key={`${st.designId}:${s.id}:${s.p.did}`} shape={s} />
        ) : (
          <NumField key={spec.key} spec={spec} value={s.p[spec.key] ?? 0} onCommit={v => st.commit(updateShape(st.doc, s.id, { ...s.p, [spec.key]: v }), st.selection)} />
        )))}
      </div>
      <div className="props-row">
        <button className={`btn sm ${s.guide ? 'ley' : ''}`} onClick={() => runEditAction('guideSelection')}><Icon name="guide" size={14} />{t('studio.act.guide')} · {actionKey('guideSelection')}</button>
        {s.bind && (
          <Tip content={t('studio.bound', { name: bindName ?? '', seq: src?.seq ?? '' })}>
            <button className="btn sm" onClick={() => runEditAction('detach')}><Icon name="detach" size={14} />{t('studio.act.detach')} · {actionKey('detach')}</button>
          </Tip>
        )}
      </div>
    </PropsWindow>
  )
}

export function runStudioTestCode(code: string): boolean {
  if (isWeeklyWorkshop() || !executeTestCode(game, code)) return false
  if (code.trim().toLowerCase() === 'whosyourdaddy') {
    useUI.getState().setSettings({ sigilPreviews: false })
    const current = useStudio.getState()
    if (!current.designId || !game.designReady(current.designId)) current.set({ solveEnabled: false })
  }
  saveNow()
  return true
}
export async function runStudioTestCodeAsync(code: string, signal?: AbortSignal): Promise<boolean> {
  const input = code.trim().toLowerCase()
  if (isWeeklyWorkshop() || input !== 'whosyourdaddy' && input !== 'fkxqsvivo50') return false
  if (typeof Worker === 'undefined' || input === 'fkxqsvivo50' && game.state.speedrun) return runStudioTestCode(code)
  const owner = game, view = useUI.getState().view, release = holdOnlineClock()
  try {
    let prepared = false
    // A finishing editor analysis can legitimately discover a rule while the
    // first snapshot is in flight. Rebase once; never overwrite those changes.
    for (let attempt = 0; attempt < 2 && !prepared; attempt++) {
      prepared = await prepareTestCode(owner, signal, () => game === owner && useUI.getState().view === view, input)
      if (game !== owner || useUI.getState().view !== view || signal?.aborted) break
    }
    if (!prepared) throw new Error('Test preparation input changed')
    if (input === 'whosyourdaddy') {
      useUI.getState().setSettings({ sigilPreviews: false })
      const current = useStudio.getState()
      if (!current.designId || !owner.designReady(current.designId)) current.set({ solveEnabled: false })
    }
    saveNow()
    return true
  } finally { release() }
}

// Session-only command drafts never enter player saves or settings.
const commandDrafts = new WeakMap<object, { text: string; history: string[] }>()

export function CommandBar({ onAction, mobileOpen, onMobileOpenChange }: {
  onAction: (a: 'save' | 'undo' | 'redo' | 'fit' | 'clear') => void
  mobileOpen: boolean; onMobileOpenChange: (open: boolean) => void
}) {
  useLocale()
  const st = useEditorState()
  const mobile = useDevice(s => s.mobile)
  const [draft] = useState(() => {
    let value = commandDrafts.get(game)
    if (!value) { value = { text: '', history: [] }; commandDrafts.set(game, value) }
    return value
  })
  const [text, setText] = useState(draft.text)
  const updateText = (value: string) => { draft.text = value; setText(value) }
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [hist, setHist] = useState<string[]>(draft.history)
  const [hi, setHi] = useState(-1)
  const [focus, setFocus] = useState(false)
  const [caret, setCaret] = useState(0)
  const [running, setRunning] = useState(false)
  const busy = useRef(false)
  const cancelled = useRef(false)
  const testAbort = useRef<AbortController | undefined>(undefined)
  const pasteEpoch = useRef(0)
  const selection = useRef({ start: 0, end: 0 })
  useEffect(() => {
    const stop = () => { cancelled.current = true; testAbort.current?.abort(); pasteEpoch.current++ }
    const hide = () => { if (document.hidden) stop() }
    window.addEventListener('pagehide', stop); document.addEventListener('visibilitychange', hide)
    return () => { stop(); window.removeEventListener('pagehide', stop); document.removeEventListener('visibilitychange', hide) }
  }, [])
  useEffect(() => { if (!mobile) onMobileOpenChange(false) }, [mobile, onMobileOpenChange])
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    if (mobile && mobileOpen) ref.current?.setSelectionRange(selection.current.start, selection.current.end)
  }, [mobile, mobileOpen])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !useUI.getState().modal && !editingText(e.target)) {
        e.preventDefault()
        if (mobile) onMobileOpenChange(true)
        requestAnimationFrame(() => ref.current?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobile, onMobileOpenChange])
  const active = commandAt(text, caret)
  const sug = (focus || mobile && mobileOpen) && active.text.trim() && !running ? suggest(active.text).filter(c => commandAvailable(game, c.descKey)).slice(0, 6) : []
  const complete = (value: string) => {
    const next = text.slice(0, active.start) + value + text.slice(active.end)
    const pos = active.start + value.length
    updateText(next); setCaret(pos); selection.current = { start: pos, end: pos }
    requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(pos, pos) })
  }
  const run = async () => {
    const src = text.trim()
    if (!src || busy.current) return
    busy.current = true; cancelled.current = false; setRunning(true)
    testAbort.current = new AbortController()
    pasteEpoch.current++
    const owner = game
    let changed = false
    try {
      const result = await runCommands(src, () => {
        const current = useStudio.getState()
        return {
          doc: current.doc,
          selection: current.selection,
          unlocked: (k, id) => game.consoleUnlocked(k, id),
          canPlace: (doc, prim, count) => canPlaceInTrial(doc, current.trial, prim, count),
          num: s => tryEvaluate(s),
          paint: game.ctx().paint,
          inscription: game.hasResearch('r.ins'),
          canEmbed: did => (`d${did}` !== current.designId || game.stats.get('sub.cycles') >= 1) && game.productionShape(`d${did}`)?.kind === 'generator',
          runTestCode: runStudioTestCode,
          runTestCodeAsync: code => runStudioTestCodeAsync(code, testAbort.current?.signal),
        }
      }, r => {
        const current = useStudio.getState()
        if (r.doc) { current.commit(r.doc, r.select ?? current.selection); changed = true }
        else if (r.select) current.select(r.select)
        if (r.action) onAction(r.action)
      }, () => new Promise(resolve => window.setTimeout(resolve, 0)), { cancelled: () => cancelled.current || game !== owner })
      if (changed) sfx('place', { tone: 5 })
      const ok = result.completed === result.total
      const detail = result.last?.message ? t(result.last.message.key, result.last.message.params) : t('cmd.msg.failed')
      setMsg(result.total > 1
        ? { ok, text: ok ? t('cmd.msg.batchDone', { count: result.completed }) : t('cmd.msg.batchFailed', { n: result.completed + 1, count: result.completed, detail }) }
        : result.last?.message ? { ok, text: detail } : null)
      draft.history = [src, ...draft.history.filter(x => x !== src)].slice(0, 40)
      setHist(draft.history)
      setHi(-1)
      updateText(result.remaining); setCaret(0); selection.current = { start: 0, end: 0 }
    } catch (error) {
      console.warn('[command]', error)
      setMsg({ ok: false, text: t('cmd.msg.failed') })
    } finally { busy.current = false; testAbort.current = undefined; setRunning(false) }
  }
  const stop = () => { cancelled.current = true; testAbort.current?.abort() }
  const close = () => { stop(); pasteEpoch.current++; setFocus(false); st.set({ showLabels: false }); onMobileOpenChange(false) }
  const paste = async () => {
    const field = ref.current, epoch = ++pasteEpoch.current
    if (!field || busy.current) return
    try {
      const value = await navigator.clipboard.readText()
      if (pasteEpoch.current !== epoch || !field.isConnected || busy.current) return
      field.setRangeText(value, field.selectionStart, field.selectionEnd, 'end')
      updateText(field.value); setCaret(field.selectionStart)
      selection.current = { start: field.selectionStart, end: field.selectionEnd }
      setMsg(null); field.focus({ preventScroll: true })
    } catch {
      if (pasteEpoch.current !== epoch || !field.isConnected) return
      setMsg({ ok: false, text: t('studio.cmd.pasteFailed') }); field.focus({ preventScroll: true })
    }
  }
  const suggestions = sug.length > 0 && <div className="cmd-sug panel">
          {sug.map(s => (
            <button type="button" key={s.verb} className="cmd-sug-row" onMouseDown={e => e.preventDefault()} onClick={() => complete(s.syntax)}>
              <span className="mono">{s.syntax}</span><span className="dim">{t(s.descKey)}</span>
            </button>
          ))}
        </div>
  const field = <textarea ref={ref} className={`cmd-input mono${mobile ? ' mobile-command-input' : ''}`} value={text} rows={mobile ? 8 : Math.min(6, text.split('\n').length)} readOnly={running} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" enterKeyHint={mobile ? 'enter' : 'send'} aria-label={t('studio.cmd.title')} placeholder={t(mobile ? 'studio.cmd.placeholder.m' : 'studio.cmd.placeholder')}
        onFocus={() => { setFocus(true); st.set({ showLabels: true }) }}
        onBlur={() => { setFocus(false); st.set({ showLabels: false }) }}
        onChange={e => { updateText(e.target.value); setCaret(e.target.selectionStart); setMsg(null) }}
        onSelect={e => { setCaret(e.currentTarget.selectionStart); selection.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd } }}
        onKeyDown={e => {
          e.stopPropagation()
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key === 'Escape') { if (mobile) { e.preventDefault(); close() } else ref.current?.blur(); return }
          if (running) return // readOnly preserves selection, copying and focus navigation.
          const singleLine = !text.includes('\n')
          if (e.key === 'Enter' && (!mobile && !e.shiftKey || mobile && (e.ctrlKey || e.metaKey))) { e.preventDefault(); void run() }
          else if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && sug[0]) {
            e.preventDefault()
            complete(sug[0].verb + ' ')
          }
          else if (e.key === 'ArrowUp' && hist.length && (!mobile && singleLine || e.ctrlKey)) { e.preventDefault(); const n = Math.min(hist.length - 1, hi + 1); setHi(n); updateText(hist[n]); setCaret(hist[n].length) }
          else if (e.key === 'ArrowDown' && (!mobile && singleLine || e.ctrlKey)) { e.preventDefault(); const n = hi - 1; setHi(Math.max(-1, n)); const value = n >= 0 ? hist[n] : ''; updateText(value); setCaret(value.length) }
        }} />
  const controls = <>
    <button type="button" className={`btn ${mobile ? 'primary' : 'sm'}`} disabled={running || !text.trim()} onMouseDown={e => e.preventDefault()} onClick={() => void run()}>{t('studio.cmd.run')}</button>
    {running && <button type="button" className={`btn${mobile ? '' : ' sm'}`} onClick={stop}>{t('studio.cmd.cancel')}</button>}
  </>
  const status = msg && <Tip content={msg.text}><span className={`cmd-msg ${msg.ok ? '' : 'bad'}`} role="status">{msg.text}</span></Tip>
  if (mobile) return mobileOpen ? <MobileCommandDialog onClose={close}>
    <header className="mobile-command-head"><Icon name="command" /><span className="serif">{t('studio.cmd.title')}</span><span className="spacer" />
      <button type="button" className="btn ghost icon" aria-label={t('studio.cmd.tutorial')} onClick={() => { close(); openWiki({ id: 'console-start' }) }}><span aria-hidden="true">?</span></button>
      <button type="button" className="btn ghost icon" aria-label={t('common.close')} onClick={close}><Icon name="close" /></button>
    </header>
    <div className="mobile-command-body">
      <div className="mobile-command-edit-actions">
        <button type="button" className="btn" disabled={running} onMouseDown={e => e.preventDefault()} onClick={() => void paste()}>{t('wiki.ui.paste')}</button>
        <button type="button" className="btn" aria-label={t('studio.cmd.selectAll')} disabled={running || !text} onMouseDown={e => e.preventDefault()} onClick={() => { ref.current?.focus({ preventScroll: true }); ref.current?.select() }}>{t('touch.all')}</button>
        <select className="field" aria-label={t('studio.cmd.history')} value="" disabled={running || !hist.length} onChange={e => {
          if (!e.target.value) return
          const n = Number(e.target.value); if (!Number.isInteger(n) || !hist[n]) return
          updateText(hist[n]); setCaret(hist[n].length); setHi(n); setMsg(null)
          selection.current = { start: hist[n].length, end: hist[n].length }
          requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(hist[n].length, hist[n].length) })
        }}><option value="">{t('studio.cmd.history')}</option>{hist.map((item, i) => <option key={i} value={i}>{i + 1}. {item.replace(/\s+/g, ' ').slice(0, 70)}</option>)}</select>
      </div>
      {field}
      {status}
      <p className="mobile-command-hint dim">{t('studio.cmd.mobileHint')}</p>
      {suggestions && <details className="mobile-command-suggestions"><summary>{t('studio.cmd.suggestions')}</summary>{suggestions}</details>}
    </div>
    <footer className="mobile-command-footer">{controls}<button type="button" className="btn ghost" onClick={close}>{t('common.close')}</button></footer>
  </MobileCommandDialog> : null
  return <div className={`cmdbar ${focus ? 'focus' : ''}`}>
      {suggestions}<Icon name="command" size={15} />{field}{controls}{status}
      <Help title={t('studio.cmd.title')} article="console-start" section="run">{t('studio.cmd.help')}</Help>
    </div>
}

function MobileCommandDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const viewport = useDevice(s => s.viewport)
  useEffect(() => {
    const el = ref.current!, back = document.activeElement as HTMLElement | null
    if (typeof el.showModal === 'function') el.showModal()
    else { el.parentElement?.classList.add('legacy'); el.setAttribute('open', '') }
    el.focus({ preventScroll: true })
    return () => { el.close?.(); if (back?.isConnected && back.getClientRects().length) back.focus({ preventScroll: true }) }
  }, [])
  return createPortal(<div className="mobile-command-back" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}><dialog ref={ref} tabIndex={-1} className="mobile-command-dialog panel" aria-label={t('studio.cmd.title')} aria-modal="true"
    style={{ '--cmd-width': `${viewport.width}px`, '--cmd-left': `${viewport.left}px`, '--cmd-height': `${viewport.height}px`, '--cmd-top': `${viewport.top}px` } as CSSProperties}
    onCancel={e => { e.preventDefault(); onClose() }} onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      if (e.key === 'Tab') {
        const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),textarea,select:not(:disabled)')]
        const first = items[0], last = items.at(-1)
        if (e.shiftKey && (document.activeElement === first || document.activeElement === e.currentTarget)) { e.preventDefault(); last?.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
    }} onPointerDown={e => {
      if (e.target !== e.currentTarget) return
      const r = e.currentTarget.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose()
    }}>{children}</dialog></div>, document.body)
}
