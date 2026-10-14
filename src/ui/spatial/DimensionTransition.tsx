import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { t } from '../../i18n'
import { flushSaves, game, onGameReplaced, saveNow, setCinematicPaused } from '../runtime'
import { useUI } from '../store'
import { useTipStore } from '../kit/Tip'
import { useDevice } from '../kit/device'
import { dimensionSound } from '../audio/sfx'
import { setMusicVolume } from '../audio/music'
import { arrivalDrawing, arrivalPending, transitionFrame } from './dimensionTransitionModel'
import type { ArrivalRect, ArrivalView } from './dimensionTransitionScene'
import { useStudio } from '../studio/studioStore'
import './dimensionTransition.css'

interface ArrivalDebug {readonly reduced:boolean;startedAt:number;completedAt?:number;play:()=>void;pause:()=>void;seek:(seconds:number)=>void;finish:()=>void}
interface Arrival {
  owner:Game
  drawing:ReturnType<typeof arrivalDrawing>
  sourceRect:ArrivalRect
  planar?:{zoom:number;px:number;py:number}
  reduced:boolean
  lowPower:boolean
  crossed:boolean
  durable:boolean
  cross:()=>void
}
let current:Arrival|null=null
let presentationHosts=0
const listeners=new Set<()=>void>()
export const subscribeDimensionTransition=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}}
export const getDimensionTransition=()=>current
const publish=()=>{for(const fn of listeners)fn()}
const rectangle=(element:Element|null):ArrivalRect=>{
  const r=element?.getBoundingClientRect()
  return r&&r.width>0&&r.height>0?{x:r.x,y:r.y,width:r.width,height:r.height}:{x:0,y:0,width:innerWidth,height:innerHeight}
}
function cross(arrival:Arrival) {
  if(arrival.crossed||arrival.owner!==game)return
  arrival.crossed=true;arrival.cross()
}
export function beginDimensionTransition(doc:SigilDoc,planar:Arrival['planar'],go:()=>void):boolean {
  if(!presentationHosts||current||useUI.getState().view!=='studio'||useUI.getState().modal||!arrivalPending(game,useStudio.getState().trial))return false
  const settings=useUI.getState().settings
  current={owner:game,drawing:arrivalDrawing(game,doc),sourceRect:rectangle(document.querySelector('.studio-canvas,.spatial-canvas')),
    planar:doc.dimension===3?game.state.studioDrafts?.['2']?.editor?.planarView:planar,
    reduced:settings.reduceMotion,lowPower:settings.perf==='saver'||useDevice.getState().mobile,crossed:false,durable:false,cross:go}
  game.state.dimensionProgress.studioArrivalSeen=true
  game.state.dimensionProgress.introSeen=true
  game.state.flags['dimension.arrivalPending']=1
  setCinematicPaused(true);useTipStore.getState().clear();useUI.setState({toasts:[]})
  current.durable=saveNow();publish();return true
}
export function finishDimensionTransition(arrive=true) {
  const previous=current
  if(!previous)return
  if(arrive&&previous.owner===game&&useUI.getState().view==='studio') {
    cross(previous)
    delete game.state.flags['dimension.arrivalPending']
    saveNow()
  }
  if(import.meta.env.DEV){const debug=(window as unknown as {__dimensionCinema?:ArrivalDebug}).__dimensionCinema;if(debug)debug.completedAt=performance.now()}
  current=null;setCinematicPaused(false);publish()
  if(arrive)requestAnimationFrame(()=>{
    if(previous.owner===game&&useUI.getState().view==='studio'&&!useUI.getState().modal)document.querySelector<HTMLElement>('.spatial-canvas canvas')?.focus({preventScroll:true})
  })
}
onGameReplaced(()=>finishDimensionTransition(false))

/** No caption or title card: the drawing, camera and sound carry the whole transition. */
export function DimensionTransition() {
  useLayoutEffect(()=>{presentationHosts++;return()=>{presentationHosts--;if(!presentationHosts)finishDimensionTransition(false)}},[])
  const arrival=useSyncExternalStore(subscribeDimensionTransition,getDimensionTransition)
  const root=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),veil=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!arrival||!root.current||!canvas.current||!veil.current)return
    let disposed=false,raf=0,elapsed=0,last=performance.now(),ready=false,reduced=arrival.reduced,held=false
    const debugWindow=window as unknown as {__holdDimensionCinema?:boolean;__dimensionCinema?:ArrivalDebug}
    let debug:typeof debugWindow.__dimensionCinema
    let scene:ReturnType<typeof import('./dimensionTransitionScene').createDimensionScene>|undefined
    const sound=dimensionSound(),container=root.current,screen=canvas.current,light=veil.current
    const focus=document.activeElement instanceof HTMLElement?document.activeElement:undefined
    container.querySelector<HTMLElement>('button')?.focus({preventScroll:true})
    setMusicVolume(useUI.getState().settings.music*.2)
    const target=():ArrivalView=>({rect:rectangle(document.querySelector('.spatial-canvas')),camera:useStudio.getState().spatialEditor?.camera})
    const resize=()=>{
      if(!arrival.crossed)Object.assign(arrival.sourceRect,rectangle(document.querySelector('.studio-canvas,.spatial-canvas')))
      scene?.resize(innerWidth,innerHeight)
    }
    const start=async()=>{
      try {
        // A successful saveNow already wrote the synchronous recovery journal.
        // Only a failed journal write requires waiting for the database transaction.
        if(!arrival.durable)await flushSaves()
        if(disposed||current!==arrival)return
        if(reduced){ready=true;last=performance.now();installDebug();return}
        const module=await import('./dimensionTransitionScene')
        if(disposed||current!==arrival||reduced)return
        scene=module.createDimensionScene(screen,arrival.drawing,arrival.sourceRect,arrival.planar,arrival.lowPower)
        resize();await scene.prepare(target())
        if(disposed||current!==arrival||reduced)return
        container.dataset.paths=String(scene.paths);container.dataset.points=String(scene.points)
      } catch(error) {
        console.warn('[dimension transition] using reduced arrival',error)
        reduced=true;screen.hidden=true
      }
      if(disposed)return
      ready=true;last=performance.now()
      installDebug()
    }
    void start()
    const watchdog=window.setTimeout(()=>{if(!ready&&!disposed&&!(import.meta.env.DEV&&debugWindow.__holdDimensionCinema)){reduced=true;ready=true;last=performance.now();screen.hidden=true;installDebug()}},2500)
    let previous=''
    const paint=()=>{
        const frame=transitionFrame(elapsed,reduced)
        if(frame.crossed)cross(arrival)
        if(frame.done){finishDimensionTransition();return}
        container.style.opacity=String(frame.opacity)
        light.style.opacity=String(frame.veil)
        container.dataset.phase=frame.phase;container.dataset.time=elapsed.toFixed(3)
        if(!reduced) {
          if(previous!==frame.phase){previous=frame.phase;sound.cue(frame.phase)}
          try {scene?.draw(elapsed,target())}catch(error){console.warn('[dimension transition] draw failed',error);reduced=true;elapsed=0;screen.hidden=true}
        }
    }
    function installDebug() {
      if(!import.meta.env.DEV||debug)return
      held=debugWindow.__holdDimensionCinema===true
      debug={get reduced(){return reduced},startedAt:last,play:()=>{held=false;elapsed=0;last=performance.now();if(debug){debug.startedAt=last;delete debug.completedAt}},pause:()=>{held=true},seek:seconds=>{if(current!==arrival)return;held=true;elapsed=Math.max(0,Math.min(6,seconds));paint()},finish:()=>finishDimensionTransition()}
      debugWindow.__dimensionCinema=debug
    }
    if(ready)installDebug()
    const tick=(now:number)=>{
      const delta=Math.max(0,(now-last)/1000);last=now
      if(current!==arrival||arrival.owner!==game||useUI.getState().view!=='studio'){finishDimensionTransition(false);return}
      if(ready&&!document.hidden&&!held){elapsed+=delta;paint()}
      raf=requestAnimationFrame(tick)
    }
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finishDimensionTransition();return}
      if(e.key==='Tab'||(e.key==='Enter'||e.key===' ')&&e.target===container.querySelector('button'))return
      e.preventDefault();e.stopImmediatePropagation()
    }
    // Finish before the authority's visibility handler runs. A hidden tab then
    // follows normal offline settlement instead of pausing production indefinitely.
    const visibility=()=>{last=performance.now();sound.mute(document.hidden);if(document.hidden)finishDimensionTransition()}
    const lost=(e:Event)=>{e.preventDefault();reduced=true;ready=true;elapsed=0;screen.hidden=true}
    window.addEventListener('keydown',key,true);window.addEventListener('resize',resize)
    document.addEventListener('visibilitychange',visibility,true);screen.addEventListener('webglcontextlost',lost)
    raf=requestAnimationFrame(tick)
    return()=>{
      disposed=true;cancelAnimationFrame(raf);clearTimeout(watchdog);scene?.dispose();sound.stop()
      if(import.meta.env.DEV&&debugWindow.__dimensionCinema===debug)delete debugWindow.__dimensionCinema
      setMusicVolume(useUI.getState().settings.music)
      window.removeEventListener('keydown',key,true);window.removeEventListener('resize',resize)
      document.removeEventListener('visibilitychange',visibility,true);screen.removeEventListener('webglcontextlost',lost)
      if(focus?.isConnected&&useUI.getState().view!=='studio')focus.focus({preventScroll:true})
    }
  },[arrival])
  if(!arrival)return null
  return <div ref={root} className="dimension-transition" role="dialog" aria-modal="true" aria-label={t('dimension.campaign.dimension')}
    onPointerUp={e=>{if(Number(root.current?.dataset.time??0)>.25){e.preventDefault();e.stopPropagation();finishDimensionTransition()}}}>
    <canvas ref={canvas} aria-hidden="true"/><div ref={veil} className="dimension-transition-veil" aria-hidden="true"/>
    <button className="dimension-transition-skip" aria-label={t('dimension.skip')} onClick={()=>finishDimensionTransition()}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5L12 12L4 19Z M12 5L20 12L12 19Z" fill="currentColor"/></svg>
    </button>
  </div>
}
