import { useEffect, useRef, useState } from 'react'
import type { LeyLine } from '../../core/ley/ley'
import { exportLeyLines, importLeyLines, LEY_SHARE_LINE_LIMIT } from '../../core/ley/share'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { downloadText } from '../kit/download'
import { useUI } from '../store'
import { Help } from '../kit/Tip'

export function LeyLineSharing({onApply, standalone = false}:{onApply:(lines:LeyLine[])=>void; standalone?: boolean}) {
  useLocale()
  const [text,setText]=useState(''),[note,setNote]=useState('')
  const field=useRef<HTMLTextAreaElement>(null),file=useRef<HTMLInputElement>(null),mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const generate=()=>{const code=exportLeyLines(game.state.ley.lines);setText(code);setNote('');return code}
  const requestImport=(code:string)=>{
    try {
      const lines=importLeyLines(code),owner=game
      useUI.getState().setModal({kind:'confirm',titleKey:'ley.share.import',bodyKey:'ley.share.confirm',params:{n:lines.length,max:Math.floor(game.stats.get('ley.lines'))},confirmKey:'ley.share.apply',onConfirm:()=>{
        if(game!==owner||!mounted.current)return
        onApply(lines);setNote('ley.share.imported')
      }})
    }catch {setNote('ley.share.invalid')}
  }
  const heading = <>{t('ley.share.title')} <Help title={t('ley.share.title')} article="ley" section="sharing">{t('ley.share.help',{max:LEY_SHARE_LINE_LIMIT})}</Help></>
  const content = <>
    <textarea ref={field} className="field" rows={3} value={text} maxLength={128*1024} aria-label={t('ley.share.code')} placeholder={t('ley.share.code')} onChange={e=>{setText(e.target.value);setNote('')}}/>
    <div className="ley-preset-actions">
      <button className="btn sm" disabled={!game.state.ley.lines.length} onClick={()=>{try {generate()}catch{setNote('ley.share.invalid')}}}>{t('ley.share.export')}</button>
      <button className="btn sm ghost" disabled={!text.trim()} onClick={async()=>{
        try {await navigator.clipboard.writeText(text);if(mounted.current)setNote('share.copied')}
        catch {if(mounted.current){field.current?.focus();field.current?.select();setNote('ley.share.copyManual')}}
      }}>{t('share.copy')}</button>
      <button className="btn sm ghost" disabled={!game.state.ley.lines.length} onClick={()=>{
        try {downloadText(generate(),`sigilwright-ley-lines-${Date.now()}.txt`)}catch{setNote('ley.share.downloadFailed')}
      }}>{t('ley.share.file')}</button>
      <button className="btn sm" disabled={!text.trim()} onClick={()=>requestImport(text)}>{t('ley.share.import')}</button>
      <button className="btn sm ghost" onClick={()=>file.current?.click()}>{t('ley.share.openFile')}</button>
    </div>
    <input ref={file} type="file" accept=".txt,text/plain" hidden aria-label={t('ley.share.openFile')} onChange={async e=>{
      const input=e.target.files?.[0],owner=game;e.target.value=''
      if(!input)return
      try {
        if(input.size>128*1024)throw new Error('file too large')
        const code=await input.text()
        if(!mounted.current||game!==owner)return
        setText(code);requestImport(code)
      }catch {if(mounted.current&&game===owner)setNote('ley.share.invalid')}
    }}/>
    <p className="an-sub" role="status">{note&&t(note)}</p>
  </>
  return standalone
    ? <section className="ley-line-sharing ley-share-page"><h2 className="an-eyebrow eyebrow">{heading}</h2>{content}</section>
    : <details className="an-group ley-line-sharing ley-fold"><summary className="an-eyebrow eyebrow">{heading}</summary>{content}</details>
}
