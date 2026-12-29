import css from './startup.css?inline'
import { desktop } from './desktop'
import type { StartupAsset } from './startupDiagnostics'
import type { Locale } from '../i18n/locales'

const COPY = {
  'zh-CN': {brand:'法阵工学',tag:'以几何为文，以星辰为墨',heading:'正在启动游戏',elapsed:'耗时',resources:'启动资源',arrived:'项已加载',pending:'正在检查资源加载状态',waiting:'正在加载',failed:'资源加载失败',
    stages:['加载游戏资源','启动游戏程序','正在准备操作界面','显示游戏界面'],ready:'游戏界面已就绪',runtime:'游戏运行',slow:'游戏资源还在加载。可以继续等待，或重新载入页面。',
    module:'主程序',vendor:'运行组件',style:'界面样式',release:'更新公告',entry:'启动脚本',other:'程序资源',stage:'启动阶段'},
  'en-US': {brand:'Sigilwright',tag:'Geometry as script, stars as ink',heading:'Starting the game',elapsed:'Elapsed',resources:'Startup resources',arrived:'loaded',pending:'Checking resource loading status',waiting:'Loading',failed:'Resource loading failed',
    stages:['Load resources','Start game code','Set up controls','Show the interface'],ready:'Game interface ready',runtime:'Game running',slow:'Game resources are still loading. Keep waiting or reload the page.',
    module:'Game program',vendor:'Runtime components',style:'Interface styles',release:'Release notes',entry:'Startup script',other:'Program resource',stage:'Startup stages'},
  'ja-JP': {brand:'Sigilwright',tag:'幾何学を文字に、星々をインクに',heading:'ゲームを起動しています',elapsed:'経過時間',resources:'起動時の読み込み',arrived:'件',pending:'読み込み状況を確認しています',waiting:'読み込み中',failed:'データを読み込めませんでした',
    stages:['ゲームデータを読み込んでいます','ゲームを起動しています','操作画面を準備しています','ゲーム画面を表示しています'],ready:'ゲーム画面の準備ができました',runtime:'ゲームの実行',slow:'ゲームのデータを読み込んでいます。このまま待つか、ページを再読み込みしてください。',
    module:'ゲーム本体',vendor:'実行コンポーネント',style:'画面スタイル',release:'更新情報',entry:'起動スクリプト',other:'プログラムデータ',stage:'起動状況'},
  'ru-RU': {brand:'Sigilwright',tag:'Геометрия — письмена, звёзды — чернила',heading:'Запуск игры',elapsed:'Прошло',resources:'Загрузка ресурсов',arrived:'',pending:'Проверка состояния загрузки',waiting:'Загрузка',failed:'Не удалось загрузить ресурсы',
    stages:['Загрузка ресурсов','Запуск игры','Подготовка управления','Открытие игрового интерфейса'],ready:'Интерфейс игры готов',runtime:'Работа игры',slow:'Ресурсы игры ещё загружаются. Можно подождать или перезагрузить страницу.',
    module:'Код игры',vendor:'Компоненты игры',style:'Стили интерфейса',release:'Список изменений',entry:'Скрипт запуска',other:'Ресурс программы',stage:'Этапы запуска'},
} as const

export function createStartupPresentation(panel: HTMLElement, language: Locale, fontScale=1, reducedMotion=false) {
  const w = COPY[language]
  if (!document.getElementById('startup-theme')) {
    const style = document.createElement('style')
    style.id = 'startup-theme'; style.textContent = css; document.head.append(style)
  }
  const desk = document.getElementById('entry-desk')
  panel.className = 'entry-surface startup-screen' + (reducedMotion ? ' boot-reduce-motion' : '')
  panel.style.setProperty('--entry-scale', String(Math.min(1.5, Math.max(1, fontScale))))
  panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', w.heading)
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text='') => {
    const node = document.createElement(tag); node.className = cls; node.textContent = text; return node
  }
  const frame = el('div','entry-layout startup-frame'), word = el('header','entry-word')
  word.setAttribute('lang',language)
  const brand = el('div','entry-brand',language==='zh-CN'?'SIGILWRIGHT':'法阵工学')
  brand.setAttribute('lang',language==='zh-CN'?'en':'zh-CN')
  word.append(brand, el('h1','',w.brand), el('p','entry-tag',w.tag))
  const body = el('div','entry-controls startup-copy'), title = el('h2','startup-current')
  title.setAttribute('role','status')
  const meter = el('div','startup-meter')
  meter.setAttribute('role','progressbar'); meter.setAttribute('aria-label',w.stage)
  meter.setAttribute('aria-valuemin','0'); meter.setAttribute('aria-valuemax','4')
  const segments = w.stages.map(()=>el('span','')); meter.append(...segments)
  const more = el('div','startup-more'), metrics=el('div','startup-metrics'), count=el('span',''), elapsed=el('span','startup-elapsed')
  const waiting=el('p','startup-waiting'), description=el('p','startup-description'), footer=el('div','startup-footer')
  metrics.append(count,elapsed); more.append(metrics,waiting,description,footer)
  more.hidden=true
  const actions=document.getElementById('startup-actions'), message=document.getElementById('startup-message')
  if (actions && message) {
    message.replaceChildren(meter,el('span','',w.heading),title)
    body.append(actions,more)
  } else body.append(meter,title,more)
  frame.append(word,body); panel.replaceChildren(frame)
  const assetName=(a:StartupAsset)=>a.kind==='stylesheet'?w.style:/\/mount-/.test(a.url)?w.module:/\/vendor-/.test(a.url)?w.vendor:/\/releases-/.test(a.url)?w.release:/\/index-/.test(a.url)||/\/main\.ts/.test(a.url)?w.entry:w.other
  const stageOf=(phase:string)=>phase==='interface-mounted'?4:phase==='render-requested'?3:phase==='runtime-attached'?2:phase==='game-module-loaded'?1:0
  const clock=(ms:number)=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(v=>String(v).padStart(2,'0')).join(':')
  let previous=-1
  return {
    footer,
    update(phase:string,assets:StartupAsset[],elapsedMs:number,slow=false) {
      const stage=stageOf(phase)
      if(previous!==stage){
        previous=stage; desk?.setAttribute('data-step',String(stage))
        if(stage===4)actions?.remove()
        title.textContent=stage===4?w.ready:w.stages[stage]
        meter.setAttribute('aria-valuenow',String(stage))
        segments.forEach((seg,j)=>{seg.className=j<stage?'complete':j===stage?'current':''})
      }
      const loaded=assets.filter(a=>a.state==='loaded').length
      const fraction=assets.length ? loaded/assets.length : 0
      if(stage===0) desk?.style.setProperty('--entry-file-progress',String(fraction))
      meter.style.setProperty('--startup-step-progress',stage===0&&assets.length?(fraction*100)+'%':'100%')
      count.textContent=assets.length?`${w.resources}  ${loaded} / ${assets.length} ${w.arrived}`.trimEnd():w.pending
      meter.setAttribute('aria-valuetext',title.textContent+' · '+count.textContent)
      elapsed.textContent=w.elapsed+' '+clock(elapsedMs)
      const pending=assets.filter(a=>a.state!=='loaded'),names=[...new Set(pending.map(assetName))].slice(0,2)
      waiting.textContent=names.length?(pending.some(a=>a.state==='failed')?w.failed:w.waiting)+' · '+names.join(language==='zh-CN'||language==='ja-JP'?'、':', '):''
      description.textContent=slow&&stage===0?w.slow:''
      more.hidden=!!desktop||(!slow&&elapsedMs<950)
    },
    fail(phase:string,elapsedMs:number) {
      if(desk)desk.hidden=true
      panel.className+=' startup-error'
      const surface=el('div','startup-recovery'),stage=stageOf(phase)
      surface.append(el('div','startup-kicker',(stage===4?w.runtime:w.stages[stage])+' · '+w.elapsed+' '+clock(elapsedMs)))
      frame.replaceChildren(surface); footer.replaceChildren(); return surface
    },
  }
}
