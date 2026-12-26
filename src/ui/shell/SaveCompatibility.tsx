import { useEffect, useRef, useState } from 'react'
import { Game } from '../../core/economy/game'
import type { GameState } from '../../core/economy/types'
import type { RecoveryMode } from '../../core/save/compatibility'
import { SAVE_SLOT_IDS, type SaveSlotId } from '../../core/save/slots'
import { unpack } from '../../core/save/save'
import { hasKey, t, useLocale, type Locale } from '../../i18n'
import { readRecoveryInBackground } from '../saveLoader'
import { activeSaveSlot, game, replaceSaveSlotPersisted, saveIsBusy, saveSlotInfos, saveSlotName, switchSaveSlotPersisted } from '../runtime'
import { downloadText } from '../kit/download'
import { useUI } from '../store'
import './saveSlots.css'

const reasonCopy = new Map<string, readonly [string, string, string]>([
  ['incompatible', ['不兼容', '互換性がありません', 'Несовместимые данные']],
  ['unsupported primitive', ['不支持的图元', '未対応の図形要素', 'Неподдерживаемый примитив']],
  ['unsupported construction binding', ['不支持的构造约束', '未対応の作図拘束', 'Неподдерживаемая привязка построения']],
  ['missing construction source', ['缺少构造来源', '作図元が見つかりません', 'Отсутствует исходный примитив для построения']],
  ['duplicate shape or invalid sequence', ['图元重复或序号无效', '図形要素が重複しているか、連番が無効です', 'Дубликат примитива или недопустимый порядковый номер']],
  ['invalid design', ['阵图无效', '設計図が無効です', 'Недопустимый чертёж']],
  ['invalid draft', ['草稿无效', '下書きが無効です', 'Недопустимый черновик']],
  ['invalid album entry', ['图录条目无效', '作品集の項目が無効です', 'Недопустимая запись в портфолио']],
  ['additional draft retained in original', ['其余草稿保留在原始存档中', '追加の下書きは元のセーブデータに保持されています', 'Дополнительный черновик сохранён в исходном сохранении']],
  ['historical portfolio retained in archive', ['历史图录保留在档案中', '過去の作品集はアーカイブに保存されています', 'Прежние записи портфолио сохранены в архиве']],
  ['retained in original; runtime state rebuilt', ['原始存档中仍有记录，运行状态已重建', '元のセーブデータに残し、実行状態を再構築しました', 'Данные оставлены в исходном сохранении, игровое состояние восстановлено']],
  ['no readable save records in backup', ['备份中没有可读取的存档记录', 'バックアップ内に読み込めるセーブデータがありません', 'В резервной копии нет читаемых сохранений']],
])

function reasonText(raw: string, locale: Locale): string {
  const reason = raw.replace(/^Error: /, '')
  if (hasKey(reason)) return t(reason)
  if (locale === 'en-US') return raw
  const index = { 'zh-CN': 0, 'ja-JP': 1, 'ru-RU': 2 }[locale]
  const prefix = 'incompatible save: '
  const field = reason.startsWith(prefix) ? reason.slice(prefix.length) : undefined
  const text = reasonCopy.get(field === undefined ? reason : 'incompatible')?.[index]
  return field && text ? `${text} · ${field}` : text ?? raw
}

export function SaveCompatibilityPanel({raw,sourceSlot,onClose}:{raw:string;sourceSlot?:SaveSlotId;onClose:()=>void}) {
  const locale=useLocale()
  const [mode,setMode]=useState<RecoveryMode>('restart'),[accepted,setAccepted]=useState(false)
  const [preview,setPreview]=useState<GameState>(),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [target,setTarget]=useState<SaveSlotId>(()=>saveSlotInfos().find(s=>!s.exists)?.id??sourceSlot??activeSaveSlot())
  const [overwrite,setOverwrite]=useState(false)
  const mounted=useRef(true),epoch=useRef(0)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;epoch.current++}},[])
  const info=saveSlotInfos().find(s=>s.id===target),report=preview?.heritage?.report
  const title=saveSlotName(target)||t('settings.slots.default',{n:target})
  return <div className="save-compatibility" data-selectable-text>
    <p>{t('save.compatibility.intro')}</p>
    <p className="dim">{t('save.compatibility.original')}</p>
    <fieldset disabled={busy} className="save-compatibility-options">
      <legend>{t('save.compatibility.mode')}</legend>
      {(['restart','progress'] as const).map(value=><label key={value}>
        <input type="radio" name="save-recovery-mode" checked={mode===value} onChange={()=>{setMode(value);setPreview(undefined);setAccepted(false)}}/>
        <span><strong>{t('save.compatibility.'+value)}</strong><small>{t('save.compatibility.'+value+'.help')}</small></span>
      </label>)}
    </fieldset>
    {mode==='progress'&&<label className="save-recovery-check"><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>setAccepted(e.target.checked)}/>{t('save.compatibility.risk')}</label>}
    <button className="btn" disabled={busy||mode==='progress'&&!accepted} onClick={async()=>{
      setBusy(true);setError('');setPreview(undefined);const request=++epoch.current
      try {const state=await readRecoveryInBackground(raw,mode);if(mounted.current&&request===epoch.current)setPreview(state)}
      catch(e){if(mounted.current&&request===epoch.current)setError(String(e))}
      finally{if(mounted.current&&request===epoch.current)setBusy(false)}
    }}>{t(busy?'save.compatibility.working':'save.compatibility.preview')}</button>
    {report&&<section className="save-compatibility-result" aria-live="polite">
      <p>{t('save.compatibility.result',{works:report.designs,archived:report.archivedWorks,discoveries:report.discoveries,skipped:report.skipped.length})}</p>
      {!!report.skipped.length&&<details><summary>{t('save.compatibility.details')}</summary><ul>{report.skipped.slice(0,100).map((s,i)=><li key={i}><code>{s.path}</code> · {reasonText(s.reason,locale)}</li>)}</ul>
        {report.skipped.length>100&&<p>{t('save.compatibility.limited')}</p>}
        <button className="btn ghost sm" onClick={()=>downloadText(JSON.stringify(report,null,2),'sigilwright-recovery-report.json')}>{t('save.compatibility.exportReport')}</button>
      </details>}
      <label>{t('save.compatibility.destination')} <select className="field" value={target} disabled={busy} onChange={e=>{setTarget(Number(e.target.value) as SaveSlotId);setOverwrite(false)}}>
        {SAVE_SLOT_IDS.map(id=><option key={id} value={id}>{saveSlotName(id)||t('settings.slots.default',{n:id})}</option>)}
      </select></label>
      {info?.exists&&<label className="save-recovery-check"><input type="checkbox" checked={overwrite} disabled={busy} onChange={e=>setOverwrite(e.target.checked)}/>{t('save.compatibility.overwrite',{name:title})}</label>}
      <button className="btn primary" disabled={busy||saveIsBusy()||!!info?.exists&&!overwrite||mode==='progress'&&!accepted} onClick={async()=>{
        setBusy(true);setError('')
        try {
          const ok=await replaceSaveSlotPersisted(target,new Game(preview!))
          if(!mounted.current)return
          if(ok){
            const switched=target===activeSaveSlot()|| (await switchSaveSlotPersisted(target)).ok
            if(!mounted.current)return
            useUI.getState().toast({tone:'gold',titleKey:'save.compatibility.done',params:{name:title}})
            if(switched)onClose();else useUI.getState().setModal({kind:'settings',tab:'save'})
          }
          else setError('settings.slots.storage')
        }catch(e){if(mounted.current)setError(String(e))}
        finally{if(mounted.current)setBusy(false)}
      }}>{t('save.compatibility.apply')}</button>
    </section>}
    {error&&<p className="warn" role="alert">{t('save.compatibility.failed')}<br/>{reasonText(error,locale)}</p>}
  </div>
}

/** Always available after recovery; opaque originals survive normal export, saves and resets. */
export function SaveHeritagePanel() {
  useLocale()
  const [showExploration,setShowExploration]=useState(false)
  const h=game.state.heritage
  if(!h)return null
  return <section className="save-heritage">
    <h3>{t('save.compatibility.archive')}</h3>
    <p>{t('save.compatibility.result',{works:game.state.designOrder.length,archived:h.works.unavailable.length,discoveries:h.report.discoveries,skipped:h.report.skipped.length})}</p>
    <p className="dim">{t('save.compatibility.archive.help')}</p>
    {h.originals.map((o,i)=><button className="btn ghost sm" key={i} onClick={()=>downloadText(unpack('SWO1.',o.encoded),`sigilwright-original-${i+1}-${o.at}.txt`)}>{t('save.compatibility.exportOriginal',{n:i+1})}</button>)}
    {!!h.works.unavailable.length&&<details><summary>{t('save.compatibility.archivedWorks')}</summary><ul>{h.works.unavailable.slice(0,100).map((w,i)=><li key={i}>{w.name} <span className="dim">{w.path}</span></li>)}</ul>{h.works.unavailable.length>100&&<p>{t('save.compatibility.limited')}</p>}</details>}
    <button className="btn ghost sm" onClick={()=>downloadText(JSON.stringify({works:h.works,exploration:h.exploration,report:h.report},null,2),'sigilwright-archive-records.json')}>{t('save.compatibility.exportReport')}</button>
    <details onToggle={e=>setShowExploration(e.currentTarget.open)}><summary>{t('save.compatibility.exploration')}</summary>{showExploration&&<pre>{JSON.stringify(h.exploration,null,2)}</pre>}</details>
  </section>
}
