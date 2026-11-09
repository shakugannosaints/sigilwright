import css from './startup.css?inline'
import type { StartupAsset } from './startupDiagnostics'
export type StartupLanguage='zh'|'en'
const COPY={
  zh:{brand:'法阵工学',ritual:'工坊启封',elapsed:'已用',resources:'启动资源',arrived:'项已到达',pending:'正在确认启动资源',waiting:'正在加载',failed:'加载未完成',
    stages:['载入典籍','展开工坊','接通阵盘','绘出界面'],ready:'工坊就绪',runtime:'游戏运行',
    descriptions:['加载游戏程序、界面样式与运行组件。','准备图元、阵律与操作界面。','连接界面与存档管理入口。','绘制主界面与操作入口。'],
    flavors:['灯火正沿阵纹亮起。','几何归位，纸页铺展。','为第一笔留好位置。','愿每一道线，都有所回应。'],
    module:'主程序',vendor:'运行组件',style:'界面样式',release:'典籍资料',entry:'启动脚本',other:'程序资源',stage:'启动阶段'},
  en:{brand:'Sigilwright',ritual:'Opening the workshop',elapsed:'Elapsed',resources:'Startup resources',arrived:'arrived',pending:'Locating startup resources',waiting:'Loading',failed:'Not loaded',
    stages:['Gather texts','Unfold the desk','Light the circle','Draw the interface'],ready:'Workshop ready',runtime:'In game',
    descriptions:['Loading the game, interface styles and runtime components.','Preparing geometry, laws and the interface.','Connecting the interface and save controls.','Drawing the main interface and its controls.'],
    flavors:['Lamplight finds its way along the lines.','The geometry settles. The pages unfold.','A place is waiting for the first stroke.','May every line find its purpose.'],
    module:'Game program',vendor:'Runtime components',style:'Interface styles',release:'Library texts',entry:'Startup script',other:'Program resource',stage:'Startup stages'},
} as const
export function createStartupPresentation(panel:HTMLElement,language:StartupLanguage,fontScale=1,reducedMotion=false){
  const w=COPY[language]
  if(!document.getElementById('startup-theme')){const style=document.createElement('style');style.id='startup-theme';style.textContent=css;document.head.append(style)}
  panel.className=`startup-screen${reducedMotion?' boot-reduce-motion':''}`
  panel.style.cssText='';panel.style.setProperty('--startup-scale',String(Math.min(1.5,Math.max(1,fontScale))))
  panel.setAttribute('role','region');panel.setAttribute('aria-label',w.ritual)
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
  const frame=el('div','startup-frame'),brand=el('div','startup-brand',w.brand),latin=el('small','','SIGILWRIGHT · GEOMETRY & INK')
  brand.append(latin);frame.append(brand)
  const card=el('div','startup-card'),loading=el('div','startup-loading'),seal=el('div','startup-seal')
  seal.setAttribute('aria-hidden','true')
  // Trusted, fixed SVG: no downloaded assets or graphics context is needed to boot.
  seal.innerHTML='<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width=".8"><circle cx="100" cy="100" r="88" opacity=".3"/><circle cx="100" cy="100" r="79"/><circle class="boot-trace" cx="100" cy="100" r="94"/><circle cx="100" cy="100" r="43" opacity=".35"/><path d="M100 21 168.4 139.5H31.6ZM100 179 31.6 60.5h136.8Z"/><path d="M100 6v16m0 156v16M6 100h16m156 0h16M33.5 33.5l11 11m111 111 11 11M33.5 166.5l11-11m111-111 11-11" opacity=".55"/><path d="m100 83 14.7 25.5H85.3Z"/><circle cx="100" cy="100" r="3" fill="currentColor" stroke="none"/></svg>'
  seal.append(el('div','startup-seal-caption','ARS · GEOMETRIA'))
  const body=el('div','startup-copy'),kicker=el('p','startup-kicker'),title=el('h1'),description=el('p','startup-description'),flavor=el('p','startup-flavor')
  const stageNumber=el('span','startup-stage-number');kicker.append(el('span','',w.ritual),stageNumber)
  const current=el('div','startup-current');current.setAttribute('role','status');current.setAttribute('aria-live','polite');current.setAttribute('aria-atomic','true');current.append(kicker,title,description)
  const meter=el('div','startup-meter');meter.setAttribute('role','progressbar');meter.setAttribute('aria-label',w.stage);meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax','4')
  const segments=w.stages.map(()=>el('span'));meter.append(...segments)
  const steps=el('ol','startup-steps'),labels=w.stages.map((text,i)=>el('li','',`${String(i+1).padStart(2,'0')}  ${text}`));steps.append(...labels)
  const metrics=el('div','startup-metrics'),count=el('span'),elapsed=el('span','startup-elapsed'),waiting=el('p','startup-waiting')
  metrics.append(count,elapsed);body.append(current,flavor,meter,steps,metrics,waiting);loading.append(seal,body);card.append(loading);frame.append(card)
  const footer=el('div','startup-footer');frame.append(footer);panel.replaceChildren(frame)
  const assetName=(a:StartupAsset)=>a.kind==='stylesheet'?w.style:/\/mount-/.test(a.url)?w.module:/\/vendor-/.test(a.url)?w.vendor:/\/releases-/.test(a.url)?w.release:/\/index-/.test(a.url)||/\/main\.ts/.test(a.url)?w.entry:w.other
  let previous=-1
  const stageOf=(phase:string)=>phase==='interface-mounted'?4:phase==='render-requested'?3:phase==='runtime-attached'?2:phase==='game-module-loaded'?1:0
  const clock=(ms:number)=>`${String(Math.floor(Math.max(0,ms)/60000)).padStart(2,'0')}:${String(Math.floor(Math.max(0,ms)/1000)%60).padStart(2,'0')}`
  return {
    footer,
    update(phase:string,assets:StartupAsset[],elapsedMs:number,slow=false){
      const stage=stageOf(phase)
      if(previous!==stage){
        previous=stage;const i=Math.min(3,stage)
        stageNumber.textContent=`${String(Math.min(4,stage+1)).padStart(2,'0')} / 04`;title.textContent=stage===4?w.ready:w.stages[i];description.textContent=w.descriptions[i];flavor.textContent=w.flavors[i]
        meter.setAttribute('aria-valuenow',String(stage));meter.setAttribute('aria-valuetext',w.stages[i])
        for(let j=0;j<4;j++){segments[j].className=labels[j].className=j<stage?'complete':j===stage?'current':'';if(j===stage)labels[j].setAttribute('aria-current','step');else labels[j].removeAttribute('aria-current')}
      }
      if(slow&&stage===0)description.textContent=language==='zh'?'游戏资源仍在加载，可以继续等待或重新载入页面。':'Game resources are still loading. Keep waiting or reload the page.'
      const loaded=assets.filter(a=>a.state==='loaded').length
      meter.style.setProperty('--startup-step-progress',stage===0&&assets.length?`${loaded/assets.length*100}%`:'100%')
      count.textContent=assets.length?`${w.resources}  ${loaded} / ${assets.length} ${w.arrived}`:w.pending
      meter.setAttribute('aria-valuetext',`${stage===4?w.ready:w.stages[Math.min(3,stage)]} · ${count.textContent}`)
      elapsed.textContent=`${w.elapsed} ${clock(elapsedMs)}`
      const pending=assets.filter(a=>a.state!=='loaded'),names=[...new Set(pending.map(assetName))].slice(0,2)
      waiting.textContent=names.length?`${pending.some(a=>a.state==='failed')?w.failed:w.waiting} · ${names.join(language==='zh'?'、':', ')}${slow?' · '+(language==='zh'?'可以继续等待':'You can keep waiting'):''}`:''
    },
    fail(phase:string,elapsedMs:number){
      panel.className+=' startup-error';const surface=el('div','startup-recovery'),stage=stageOf(phase)
      surface.append(el('div','startup-kicker',`${stage===4?w.runtime:w.stages[Math.min(3,stage)]} · ${w.elapsed} ${clock(elapsedMs)}`))
      card.replaceChildren(surface);footer.replaceChildren();return surface
    },
  }
}
