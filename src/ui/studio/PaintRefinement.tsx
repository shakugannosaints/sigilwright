import { useEffect, useRef, useState } from 'react'
import Decimal from 'break_eternity.js'
import { game } from '../runtime'
import { useStudio } from './studioStore'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { economicVersion } from '../sigil/economicPreview'
import type { EconomicPreviewReply } from './economicPreviewEngine'
import { fmt } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { useUI } from '../store'
import { paintStar } from '../../core/paint/stars'
import { Help } from '../kit/Tip'

/** Explicit comparison runs on the existing economy Worker, never a hidden thumbnail task. */
export function PaintRefinement({ id }: { id: string }) {
  useLocale()
  const star=paintStar(id)
  const doc=useStudio(s=>s.doc),design=useStudio(s=>s.designId),nf=useUI(s=>s.settings.numberFormat)
  const level=game.researchLevel(id),context=economicVersion(game,doc),key=id+'|'+level+'|'+context+'|'+JSON.stringify(doc)
  const current=useRef(key);current.current=key
  const worker=useRef<Worker|undefined>(undefined),[result,setResult]=useState<({key:string}&NonNullable<EconomicPreviewReply['marginal']>)|undefined>(),[busy,setBusy]=useState(false),[error,setError]=useState(false)
  const timeout=useRef<number|undefined>(undefined)
  useEffect(()=>{window.clearTimeout(timeout.current);worker.current?.terminate();worker.current=undefined;setBusy(false);setResult(undefined);setError(false);return()=>{window.clearTimeout(timeout.current);worker.current?.terminate()}},[key])
  const compare=()=>{
    setBusy(true);setError(false)
    const w=new Worker(new URL('../compute.worker.ts',import.meta.url),{type:'module',name:'economy'});worker.current=w
    const fail=()=>{window.clearTimeout(timeout.current);w.terminate();if(current.current===key){setBusy(false);setError(true)}}
    timeout.current=window.setTimeout(fail,30000)
    w.onmessage=({data}:MessageEvent<EconomicPreviewReply>)=>{if(data.performanceMs!==undefined)return;window.clearTimeout(timeout.current);w.terminate();if(current.current!==key)return;setBusy(false);if(data.marginal)setResult({key,...data.marginal});else setError(true)}
    w.onerror=fail
    w.postMessage({seq:1,snapshot:analysisSnapshot(game),doc,id:design,refine:id})
  }
  const delta=result&&new Decimal(result.before).gt(0)?new Decimal(result.after).div(result.before).sub(1).mul(100).toNumber():0
  return <div className="paint-refinement" data-paint-refinement={id}><button className="btn sm" disabled={busy||!(star?game.starReady(id):game.researchReady(id))} onClick={compare}>{t(busy?'studio.analyzing':'coating.marginal.button')}{star&&<> · {t('star.'+id)}</>}</button><Help title={t('coating.marginal.button')} article="coating" section="refine">{t('coating.marginal.brief')}</Help>
    {result?.key===key&&<p className="mono">{t(result.kind ? 'coating.marginal.'+result.kind : 'coating.marginal.result',{before:fmt(result.before,nf,true),after:fmt(result.after,nf,true),delta:Math.max(0,delta).toFixed(2)})}</p>}{error&&<p role="alert">{t('coating.unfinished')}</p>}
  </div>
}
