import {createRoot} from 'react-dom/client'
import {useEffect,useRef,useState} from 'react'
import {Game} from '../../src/core/economy/game'
import {R} from '../../src/core/registry'
import {emptyDoc,type SigilDoc} from '../../src/core/sigil/types'
import {game,replaceGame} from '../../src/ui/runtime'
import {useStudio} from '../../src/ui/studio/studioStore'
import {useUI} from '../../src/ui/store'
import {Studio} from '../../src/ui/studio/Studio'
import {TipLayer} from '../../src/ui/kit/Tip'
import {installDeviceWatch} from '../../src/ui/kit/device'
import {editorInk} from '../../tools/audits/amplifier-editor-ink'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import './amplifier-editor.css'

interface Unit {i:number;type:string;n:number;k?:number;quality:number;error:number;ids:string[]}
interface Contribution {type:string;n:number;k?:number;quality:number;membership:number;crowding:number;retention:number;participation:number;span:number;chain:number;internalOrbits:number;supportedOrbits:number;selfRetention:number;value:number}
interface Value {input:number;output:number;m:number;T:number;type:string;H:number;G:number;a:number;ring:number;unitIds:number[];contributions:Contribution[];rings:number}
interface Report {empty:boolean;legal?:boolean;elapsedMs?:number;feature?:number;cost?:{L:number;eta:number};counts?:{circles:number;lines:number};symmetry?:{rotation:number;rotationQuality:number;mirrorQuality:number};subsetAlternatives?:number;units:Unit[];edges:{a:number;b:number;kind:string;quality:number;error:number;orbitKind?:string}[];misses?:{a:number;b:number;error:number}[];chain?:{layers:number;starCount:number;path:number[];ratios:number[];regularity:number;branched:boolean;unconnected:number[]};near:{n:number;k:number;matched:number;expected:number}[];values:Value[]}
const inputs=[.2,5,20,80,320,1280],names:Record<string,string>={'same-vertices':'同顶对应','nested-orbit':'整圈轨道对应','rose-tangencies':'拱卫切点对应','moon-axis':'双月对轴'}
const number=(v:number)=>Number(v.toFixed(3)).toLocaleString('zh-CN'),percent=(v:number)=>`${Number((v*100).toFixed(4))}%`
const signed=(v:number)=>Number(v.toFixed(3))===0?'0':`${v>0?'+':''}${number(v)}`
const label=(u:Unit)=>u.type==='star'?`${u.n}/${u.k} 星封`:u.type==='rose'?`${u.n} 圆拱卫`:'双月'
replaceGame(new Game())
game.state.ward=6
game.state.research=R.research.all().filter(r=>!r.id.startsWith('r.boundary.')).map(r=>r.id)
game.state.life.precisionBest=.02
for(const rule of R.rules.all())game.state.rules[rule.id]='mastered'
game.state.techniques=R.techniques.all().map(t=>t.id)
game.invalidate()
useUI.setState(s=>({settings:{...s.settings,guide:false,reduceMotion:true,geometrySound:false,uiScale:1}}))
useStudio.getState().load(undefined)
useStudio.getState().set({solveEnabled:false,snap:true,tool:'circle',planarView:{zoom:1,px:0,py:0}})
useUI.getState().resumeStudio()
installDeviceWatch()
const operations:{at:number;tool:string;shapes:number;selection:string[]}[]=[]
useStudio.subscribe((s,p)=>{if(s.doc!==p.doc)operations.push({at:performance.now(),tool:s.tool,shapes:s.doc.shapes.length,selection:[...s.selection]})})
let latestReport:Report|undefined
Object.defineProperty(window,'__amplifierLab',{value:{read:()=>({doc:useStudio.getState().doc,report:latestReport,operations,tool:useStudio.getState().tool,selection:useStudio.getState().selection,rotation:useStudio.getState().rotationPhase,settings:useUI.getState().settings})}})

function Fixture() {
  const doc=useStudio(s=>s.doc),[input,setInput]=useState(80),[retry,setRetry]=useState(0)
  const [example,setExample]=useState('verified/04-hybrid'),[exampleError,setExampleError]=useState<string>()
  const [analysis,setAnalysis]=useState<{doc:SigilDoc;report?:Report;error?:string}>(),[baseline,setBaseline]=useState<Report>()
  const previous=useRef<{doc:SigilDoc;report:Report}|undefined>(undefined)
  useEffect(()=>{
    const abort=new AbortController()
    const timer=setTimeout(async()=>{
      try {
        const body=editorInk(doc),response=await fetch('/__amplifier-study',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:abort.signal})
        const result=await response.json()
        if(!response.ok)throw new Error(result.error??'识别未完成')
        if(abort.signal.aborted)return
        if(previous.current&&previous.current.doc!==doc)setBaseline(previous.current.report)
        previous.current={doc,report:result};latestReport=result;setAnalysis({doc,report:result})
      }catch(error){if(!abort.signal.aborted){latestReport=undefined;setAnalysis({doc,error:String(error instanceof Error?error.message:error)})}}
    },180)
    return()=>{clearTimeout(timer);abort.abort()}
  },[doc,retry])
  const ready=analysis?.doc===doc,report=ready?analysis.report:undefined,value=report?.values.find(v=>v.input===input),before=baseline?.values.find(v=>v.input===input)
  const focus=(ids:string[])=>useStudio.getState().set({focusShapes:ids.length?ids:undefined})
  const delta=value&&before?value.output-before.output:undefined
  const dm=value&&before?(value.m-before.m)*Math.min(input,before.T):0
  const dt=value&&before?(value.m-1)*(Math.min(input,value.T)-Math.min(input,before.T)):0
  const openExample=async()=>{
    try {
      const response=await fetch(`/docs/reviews/2026-10-20/amplifier-geometry/editor/${example}.json`)
      if(!response.ok)throw new Error('画稿记录暂不可用，请按报告中的命令先运行创作验证。')
      const row=await response.json();useStudio.getState().commit(row.doc,[]);useStudio.getState().set({tool:'select',focusShapes:undefined});setExampleError(undefined)
    }catch(error){setExampleError(String(error instanceof Error?error.message:error))}
  }
  return <main className="amp-lab">
    <header className="amp-lab-header"><div><strong>增幅阵 · 工坊创作验证</strong><span>冻结规则 v3.1 · 识别仍在验证</span></div><p>用现有工坊工具作画。右侧仅根据真实圆线识别；存储留在本页内存。</p><div className="amp-replay"><label>本轮画稿 <select aria-label="本轮画稿" value={example} onChange={e=>setExample(e.target.value)}><option value="verified/02-chain">五芒星递阶</option><option value="verified/04-hybrid">递阶与拱卫组合</option><option value="verified/07-density">72 线密集构筑</option><option value="17-subset-before">复合封切换前</option><option value="18-subset-after">复合封切换后</option></select></label><button onClick={()=>void openExample()}>回看画稿</button></div>{exampleError&&<p role="alert">{exampleError}</p>}</header>
    <div className="amp-lab-body"><section className="amp-editor" aria-label="实际工坊编辑器"><Studio /></section>
      <aside className="amp-feedback" aria-label="阵律反馈">
        <div className="amp-feedback-head"><strong>阵律与收益</strong><label>输入 <select aria-label="试算输入" value={input} onChange={e=>setInput(Number(e.target.value))}>{inputs.map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>
        {!ready?<p role="status">正在分析当前笔迹…</p>:analysis.error?<div className="amp-error" role="alert"><strong>这一步未能完成识别</strong><p>{analysis.error}</p><button onClick={()=>setRetry(n=>n+1)}>重新识别</button><p>可继续编辑或撤销，画稿仍在。</p></div>:report?.empty?<p>先画一个圆，再连线或添加相切圆。没有阵律时仍可获得基础增幅。</p>:<>
          {value&&<section className="amp-summary" data-testid="amp-summary"><small>当前采用 · {value.type}</small><div className="amp-output">{number(input)} → <strong>{number(value.output)}</strong></div><div className="amp-mt"><span>倍率 <b>×{number(value.m)}</b></span><span>吞吐 <b>{number(value.T)}</b></span></div><p>{input>value.T?`${number(input-value.T)} 输入超出吞吐，原样通过。`:'全部输入可获得增幅。'}调整阵形会同时影响倍率和吞吐。</p>
            {delta!==undefined&&<div className={`amp-delta ${delta<0?'loss':''}`} data-testid="amp-delta">相对上次完成识别 {signed(delta)}<small>倍率变化 {signed(dm)} · 吞吐变化 {signed(dt)}</small></div>}
          </section>}
          {report&&!report.legal&&<p className="amp-error">最小特征小于试验的 0.01，当前数值只供诊断，尚不能作为有效方案。</p>}
          {report?.cost&&<p className="amp-load">负载 {number(report.cost.L)} / 80 · 超载保留 {percent(report.cost.eta)}<br/><small>{report.counts?.circles} 圆 · {report.counts?.lines} 线；辅助线不参与收益。</small></p>}
          {report?.symmetry&&<p className="amp-symmetry">全阵对称 · {report.symmetry.rotationQuality?`${report.symmetry.rotation} 阶 ${percent(report.symmetry.rotationQuality)}`:'旋转未成立'} · {report.symmetry.mirrorQuality?`镜像 ${percent(report.symmetry.mirrorQuality)}`:'镜像未成立'}</p>}
          <section className="amp-relations"><h2>成立与对应</h2>
            {report?.chain&&report.chain.starCount>=2&&<p className="amp-chain" data-testid="amp-chain">{value&&(value.H>.01)?`递阶成立 · 连续 ${report.chain.layers} 层，等比质量 ${percent(report.chain.regularity)}`:report.chain.layers>=3?`已有连续 ${report.chain.layers} 层；相邻缩放比 ${report.chain.ratios.map(r=>number(r)).join(' / ')}，等比质量 ${percent(report.chain.regularity)}。`:report.chain.branched?`目前是分叉嵌套，最长仅 ${report.chain.layers} 层；第三层需对应第二层的整圈轨道。`:report.chain.unconnected.length?`第 ${report.chain.unconnected.map(i=>i+1).join('、')} 组尚未接上递阶；请检查它与上一层的整圈轨道对应。`:`已有连续 ${report.chain.layers} 层；需要至少三层等比对应，才产生递阶收益。`}</p>}
            {!report?.units.length&&<p>尚未找到完整阵律。圆线仍有基础收益；星封需要外圆和完整的一圈连线。</p>}
            {report?.units.map(u=>{const c=value?.contributions[u.i];return <article className="amp-law" key={u.i} data-testid={`amp-unit-${u.i}`}>
              <button onMouseEnter={()=>focus(u.ids)} onMouseLeave={()=>focus([])} onFocus={()=>focus(u.ids)} onBlur={()=>focus([])} onClick={()=>focus(u.ids)}><b>{u.i+1}. {label(u)}</b><span>{u.quality===1?u.type==='star'?'封形完整':'图形完整':`近似成立 ${percent(u.quality)}`}</span></button>
              <p>{u.error<=2e-6?'笔迹误差在满分容差内。':`最大偏差 ${percent(u.error)}（相对自身半径），对应质量 ${percent(u.quality)}。`}</p>
              {c&&<details className="amp-factors"><summary>收益取舍{c.retention<.999?' · 有重叠削弱':''}{c.selfRetention<.999?' · 支撑不足':''}</summary><p>参与当前组 {percent(c.membership)} · 尺度参与 {percent(c.participation)}<br/>重叠保留 {percent(c.retention)} · 支撑 {number(c.supportedOrbits)} / {c.internalOrbits}<br/>自身支撑保留 {percent(c.selfRetention)}{c.chain>1?` · 递阶贡献 ×${number(c.chain)}`:''}</p></details>}
            </article>})}
            {report?.edges.map((edge,i)=><button className="amp-edge" key={i} onMouseEnter={()=>focus([...report.units[edge.a].ids,...report.units[edge.b].ids])} onMouseLeave={()=>focus([])} onFocus={()=>focus([...report.units[edge.a].ids,...report.units[edge.b].ids])} onBlur={()=>focus([])}>{edge.kind==='nested-orbit'?`整圈${edge.orbitKind==='midpoint'?'中点':'交点'}对应`:names[edge.kind]??edge.kind} · {percent(edge.quality)}<small>第 {edge.a+1} 与第 {edge.b+1} 组 · 最大偏差 {percent(edge.error)}</small></button>)}
            {report?.misses?.map((miss,i)=><p className="amp-near" key={`miss${i}`}>第 {miss.a+1} → {miss.b+1} 组轨道偏差 {percent(miss.error)}，超过 0.4% 对应范围。</p>)}
            {report?.near.map((n,i)=><p className="amp-near" key={i}>{n.n}/{n.k} 星封还差 {n.expected-n.matched} 条连线。未按完整星封计入。</p>)}
          </section>
          <details className="amp-help"><summary>怎样理解误差和取舍</summary><p>封形偏差相对本层半径，层间对应偏差相对两者较大半径。偏差不超过 0.0002% 时满分，其后平滑减弱，到 0.4% 时不再成立。相邻轨道很近时，支撑环的容差会更窄。</p><p>多加圆线会增加负载，也可能补足支撑、改善吞吐或加重重叠。上方列出实际倍率与吞吐变化，不能把各阵律收益简单相加。</p><p>鼠标放到阵律上或用 Tab 聚焦，可在画布中定位参与笔画。同一完整星封内的子循环不重复计为额外星封；这一识别约定仍在验证。</p></details>
          <details><summary>验证记录</summary><pre data-testid="amp-state">{JSON.stringify({shapes:doc.shapes.length,report},null,2)}</pre></details>
        </>}
        <button className="amp-clear" onClick={()=>{useStudio.getState().commit(emptyDoc(),[]);useStudio.getState().set({tool:'circle',focusShapes:undefined});setBaseline(undefined);previous.current=undefined}}>清空本轮画布</button>
      </aside>
    </div><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
