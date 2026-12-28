import { useEffect, useMemo, useRef, useState } from 'react'
import type { LeyState, LeyVec } from '../../core/ley/ley'
import { LEY_RADIUS, strokePath } from '../../core/ley/geometry'
import { captureLey, LEY_PRESET_LIMIT, restoreLey, type LeyPreset } from '../../core/ley/presets'
import { exportLeyLayout, exportLeyLines, LEY_SHARE_LINE_LIMIT, LEY_SHARE_TEXT_LIMIT, matchLeyLayout, readLeyShare } from '../../core/ley/share'
import { t } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange } from '../store'
import { sfx } from '../audio/sfx'
import { downloadText } from '../kit/download'
import { copyText } from '../kit/FileShareButton'
import { Help } from '../kit/Tip'
import { Icon } from '../kit/Icon'

type Apply = (layout: LeyState) => void

function Preview({ layout, empty, linesOnly = false }: { layout: LeyState; empty?: LeyVec[]; linesOnly?: boolean }) {
  return <svg className="ley-layout-preview" viewBox="-1.08 -1.08 2.16 2.16" aria-hidden="true" fill="none" strokeWidth=".014">
    <circle r="1" stroke="var(--line)" fill="var(--bg-1)" />
    <g transform="scale(1,-1)">
      {layout.lines.map(l => <path key={l.id} d={strokePath(l)} stroke="var(--ley)" />)}
      {empty?.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={LEY_RADIUS} stroke="var(--text-2)" strokeDasharray=".035 .02" />)}
      {!linesOnly && Object.entries(layout.pos).map(([id, p]) => <circle key={id} cx={p.x} cy={p.y} r={LEY_RADIUS} fill="var(--bg-1)" stroke="var(--gold)" />)}
    </g>
  </svg>
}

function ExportLayout({ preset }: { preset?: LeyPreset }) {
  const [linesOnly, setLinesOnly] = useState(false)
  const [note, setNote] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const { ley, blueprint } = game.state
  const layout = useMemo(() => preset?.layout ?? captureLey(ley, game.leyPoints()), [preset, ley, blueprint])
  const code = useMemo(() => {
    try {
      return linesOnly ? exportLeyLines(layout.lines) : exportLeyLayout(layout, preset?.roles ?? game.leyRoles(), preset?.name)
    } catch { return '' }
  }, [layout, preset, linesOnly])
  return <>
    <div className="ley-layout-row">
      <Preview layout={layout} linesOnly={linesOnly} />
      <div>
        <div className="ley-layout-options">
          {[false, true].map(only => <button key={String(only)} className={`btn sm ${linesOnly === only ? 'ley' : 'ghost'}`}
            aria-pressed={only === linesOnly} onClick={() => { setLinesOnly(only); setNote('') }}>
            {t(only ? 'ley.share.lines' : 'ley.share.full')}
          </button>)}
        </div>
        <p>{t(linesOnly ? 'ley.share.linesInfo' : 'ley.share.fullInfo', { n: layout.lines.length, nodes: Object.keys(layout.pos).length })}</p>
      </div>
    </div>
    <textarea ref={field} className="field mono" readOnly value={code} aria-label={t('ley.share.code')} onFocus={e => e.target.select()} />
    {(!code || note) && <p role="status">{t(code ? note : 'ley.share.invalid')}</p>}
    <div className="modal-acts">
      <button className="btn" disabled={!code} onClick={() => {
        try { downloadText(code, `sigilwright-ley-${linesOnly ? 'lines' : 'layout'}-${Date.now()}.txt`) }
        catch { setNote('ley.share.downloadFailed') }
      }}><Icon name="import" size={15} />{t(linesOnly ? 'ley.share.file' : 'ley.share.layoutFile')}</button>
      <button className="btn primary" disabled={!code} onClick={async () => {
        setNote(await copyText(code, field.current) ? 'share.copied' : 'ley.share.copyManual')
      }}><Icon name="copy" size={15} />{t('share.copy')}</button>
    </div>
  </>
}

function ImportLayout({ onApply }: { onApply: Apply }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  useEffect(() => () => { request.current++ }, [])
  const data = useMemo(() => {
    if (!text.trim()) return
    try { return readLeyShare(text) } catch { return undefined }
  }, [text])
  const match = useMemo(() => data?.slots && matchLeyLayout(data.slots, data.lines, game.leyPoints(), game.leyRoles()),
    [data, game.state.ley, game.state.blueprint])
  const layout = data && { pos: match?.pos ?? {}, lines: data.lines }
  return <>
    <div className="ley-layout-options">
      <span className="spacer">{t('ley.share.code')}</span>
      <button className="btn sm" onClick={() => file.current?.click()}>{t('ley.share.openFile')}</button>
      <input ref={file} type="file" accept=".txt,text/plain" hidden onChange={async e => {
        const input = e.target.files?.[0]
        e.target.value = ''
        if (!input) return
        const id = ++request.current
        setText('')
        try {
          if (input.size > LEY_SHARE_TEXT_LIMIT) throw new Error('file too large')
          const code = await input.text()
          if (id === request.current) { setText(code); setError(!code.trim()) }
        } catch { if (id === request.current) setError(true) }
      }} />
    </div>
    <textarea className="field mono" value={text} maxLength={LEY_SHARE_TEXT_LIMIT} aria-label={t('ley.share.code')}
      placeholder="SWLP1. / SWL1. / SWL2." onChange={e => { request.current++; setText(e.target.value); setError(false) }} />
    {(error || (text.trim() && !data)) && <p className="warn" role="alert">{t('ley.share.invalid')}</p>}
    {data && layout && <>
      <div className="ley-layout-row">
        <Preview layout={layout} empty={match?.empty} linesOnly={!match} />
        <div>
          <strong>{data.name || t(match ? 'ley.share.full' : 'ley.share.lines')}</strong>
          {match && <p className="ley-layout-match">{t('ley.share.match', { matched: match.matched, missing: match.empty.length, extra: match.extra })}</p>}
          <p>{t(match ? 'ley.share.confirmFull' : 'ley.share.confirm', { n: data.lines.length, max: Math.floor(game.stats.get('ley.lines')) })}</p>
        </div>
      </div>
      <div className="modal-acts">
        <button className="btn primary" onClick={() => onApply({ pos: { ...game.state.ley.pos, ...match?.pos }, lines: data.lines })}>
          {t(match ? 'ley.share.applyFull' : 'ley.share.apply')}
        </button>
      </div>
    </>}
  </>
}

export default function LeyLayouts({ onApply }: { onApply: Apply }) {
  useGameChange()
  const [tab, setTab] = useState<'export' | 'import' | 'local'>('export')
  const [presetId, setPresetId] = useState('')
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const presets = game.state.leyPresets
  const preset = presets.find(p => p.id === presetId)
  const restored = tab === 'local' && preset && restoreLey(preset, game.leyPoints())
  return <div className="ley-layouts">
    <div className="ley-layout-options">
      {(['export', 'import', 'local'] as const).map(key =>
        <button key={key} className={`btn ${tab === key ? 'ley' : 'ghost'}`} aria-pressed={tab === key}
          onClick={() => { setTab(key); setSaved(false) }}>{t(`ley.share.${key}`)}</button>)}
      <span className="spacer" />
      <Help title={t('ley.share.title')} article="ley" section={tab === 'local' ? 'layouts' : 'sharing'}>
        {tab === 'local' ? t('ley.preset.help', { n: LEY_PRESET_LIMIT }) : t('ley.share.help', { max: LEY_SHARE_LINE_LIMIT })}
      </Help>
    </div>
    {tab !== 'import' && <select className="field" aria-label={t('ley.presets')} value={presetId} onChange={e => {
      const id = e.target.value
      setPresetId(id); setName(presets.find(p => p.id === id)?.name ?? ''); setSaved(false)
    }}>
      <option value="">{t(tab === 'export' ? 'ley.share.current' : 'ley.preset.new')}</option>
      {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>}
    {tab === 'export' && <ExportLayout key={presetId} preset={preset} />}
    {tab === 'import' && <ImportLayout onApply={onApply} />}
    {tab === 'local' && <>
      <input className="field" value={name} maxLength={40} aria-label={t('ley.preset.name')} placeholder={t('ley.preset.name')}
        onChange={e => { setName(e.target.value); setSaved(false) }} />
      <p>{t('ley.preset.help', { n: LEY_PRESET_LIMIT })}</p>
      {saved && <p role="status">{t('ley.preset.saved')}</p>}
      {restored && <div className="ley-layout-row">
        <Preview layout={restored.layout} />
        <p>{restored.missing || restored.added
          ? t('ley.preset.restored', { missing: restored.missing, added: restored.added })
          : t('ley.share.fullInfo', { nodes: Object.keys(restored.layout.pos).length, n: restored.layout.lines.length })}</p>
      </div>}
      <div className="modal-acts">
        {preset && <button className="btn ghost" onClick={() => {
          game.removeLeyPreset(preset.id); saveNow(); setPresetId(''); setName(''); setSaved(false); sfx('tap')
        }}>{t('ley.preset.delete')}</button>}
        <button className="btn" disabled={!name.trim() || (!preset && presets.length >= LEY_PRESET_LIMIT)} onClick={() => {
          const id = game.saveLeyPreset(name, preset?.id)
          if (id) { setPresetId(id); setSaved(true); saveNow(); sfx('tap') }
        }}>{t(preset ? 'ley.preset.update' : 'ley.preset.save')}</button>
        {restored && <button className="btn primary" onClick={() => onApply(restored.layout)}>{t('ley.preset.restore')}</button>}
      </div>
    </>}
  </div>
}
