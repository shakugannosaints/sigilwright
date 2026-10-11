/** Disjoint milestone time buckets from actual paid receipts, not forecast durations. */
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const out=resolve(process.argv[2]??'docs/reviews/2026-10-12/ink-pacing-v4')
const input=Object.fromEntries(['simple','balanced','strong'].map(id=>[id,JSON.parse(readFileSync(out+'/'+id+'.json','utf8'))]))
for(const r of Object.values(input)){assert.equal(r.complete,true);assert.equal(r.receipts.length,78);assert.equal(r.strategy.trialRewards,false)}
const stages=[['起步、染色与混合器','mixer'],['环列、编织与复合炼域','hierarchy'],['同相与边界色相对应','correspondence'],
  ['反相配色及配套构筑','opposite'],['投资与定向列阵','arrays'],['孔域对应、投资与多心复合','multicentre'],['后续重复研究','complete']]
const names={simple:'少优化构筑',balanced:'积极优化构筑',strong:'强构筑候选'}
const old=JSON.parse(readFileSync('docs/reviews/2026-10-12/ink-stage-extreme/extreme.json','utf8'))
const breakdown=Object.entries(input).map(([id,r])=>{
  let previous=0
  const rows=stages.map(([name,study])=>{
    const end=study==='complete'?r.seconds:r.receipts.find(x=>x.id==='r.ink.'+study).seconds
    assert.ok(end>=previous)
    const seconds=end-previous,start=previous;previous=end
    return {name,study,start,end,seconds,minutes:seconds/60,share:seconds/r.seconds}
  })
  const totalInk=rows=>rows.reduce((sum,row)=>sum+Object.values(row.bill??row.cost).reduce((n,v)=>n+Number(v),0),0)
  return {id,name:names[id],seconds:r.seconds,hours:r.seconds/3600,stages:rows,
    studyPayments:r.receipts.length,processingPaint:totalInk(r.constructions),resetCounts:Object.fromEntries(['reforge','ascend','unity'].map(layer=>[layer,r.resets.filter(x=>x.layer===layer).length])),
    methods:r.receipts.filter(x=>['r.ink.correspondence','r.ink.opposite','r.ink.arrays','r.ink.multicentre'].includes(x.id)).map(x=>({id:x.id,minutes:x.seconds/60})),
    trialsIncluded:false}
})
const summary={scope:'Recovered ordinary-economy checkpoint with starter ink; all actual research, queues, painting and ordinary reinvestments paid. Excludes full reset recovery, human editing and optional trial rewards. Finite policies, not global optima.',
  oldReference:{seconds:old.seconds,hours:old.seconds/3600},breakdown}
writeFileSync(out+'/timeline.json',JSON.stringify(summary,null,2)+'\n')
const time=s=>`${Math.floor(s/3600)} 小时 ${Math.round(s%3600/60)} 分`
const minute=s=>(s/60).toFixed(1)
const palette=['#de9c79','#c4c984','#8aaede','#92c7b6','#b5a0d0','#d9bc80','#a2a5b7']
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>墨律 v4：构筑与投资节奏</title><style>
*{box-sizing:border-box}body{margin:0;background:#0d101b;color:#ddd9d0;font:15px/1.7 system-ui,sans-serif}main{max-width:1160px;margin:auto;padding:30px 20px}h1,h2{font-family:serif;color:#e0c58f}h1{font-size:28px}h2{font-size:19px;margin:30px 0 10px}p{color:#adb0be}a{color:#e0c58f}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.card{border:1px solid #323749;border-radius:10px;padding:18px;background:#141927}.big{font-size:23px;color:#e0c58f}.bar{height:24px;display:flex;overflow:hidden;border-radius:4px;margin:14px 0}.bar span{display:block;min-width:1px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:10px 8px;text-align:right;border-bottom:1px solid #303545}td:first-child,th:first-child{text-align:left}.table{overflow-x:auto}.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#b7b8bf}.legend i{display:inline-block;width:9px;height:9px;margin-right:5px}img{width:100%;border:1px solid #303545;border-radius:8px}.shots{display:grid;grid-template-columns:2fr 1fr;gap:16px}.small{font-size:13px}@media(max-width:700px){.cards,.shots{grid-template-columns:1fr}}</style><main>
<h1>墨律 v4：构筑与投资节奏</h1><p>方法先开放，后续投资与配色、加工构筑交错进行。下表来自 78 级研究的真实付款回放；三条路线使用相同价格、起点和购买顺序。</p>
<div class="cards">${breakdown.map(r=>`<div class="card"><div>${r.name}</div><div class="big">${time(r.seconds)}</div><div class="bar">${r.stages.map((s,i)=>`<span title="${s.name}：${minute(s.seconds)} 分钟，${(s.share*100).toFixed(1)}%" style="width:${s.share*100}%;background:${palette[i]}"></span>`).join('')}</div><a href="${r.id}-save.txt">可导入存档</a> · <a href="${r.id}-import.json">独立核验</a></div>`).join('')}</div>
<div class="legend">${stages.map(([name],i)=>`<span><i style="background:${palette[i]}"></i>${name}</span>`).join('')}</div>
<h2>每个阶段的筹资与投资时间</h2><div class="table"><table><thead><tr><th>内容</th>${breakdown.map(r=>`<th>${r.name}</th>`).join('')}</tr></thead><tbody>${stages.map(([name],i)=>`<tr><td>${name}</td>${breakdown.map(r=>`<td>${minute(r.stages[i].seconds)} 分 · ${(r.stages[i].share*100).toFixed(1)}%</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<p class="small">各行互不重叠。开启方法后到下一次研究的区间包括配方筹资、真实绘图付款、普通资源投资和必要重置，不是纯挂机时间。v3 强构筑参考为 ${time(old.seconds)}，不是新版本的指定目标。</p>
<h2>新方法的开启时刻</h2><div class="table"><table><tr><th>方法／试炼</th>${breakdown.map(r=>`<th>${r.name}</th>`).join('')}</tr>${[['边界色相对应／节墨炼域','r.ink.correspondence'],['反相配色','r.ink.opposite'],['定向列阵／疾炼','r.ink.arrays'],['多心复合／复合制墨','r.ink.multicentre']].map(([name,id])=>`<tr><td>${name}</td>${breakdown.map(r=>`<td>${r.methods.find(x=>x.id===id).minutes.toFixed(1)} 分</td>`).join('')}</tr>`).join('')}</table></div>
<h2>加工试炼已接入工坊</h2><p><a href="../../../../tests/fixtures/ink-pacing.html">打开真实工坊与试炼演示</a> · <a href="trials.json">固定预算构图对照</a> · <a href="browser/browser.json">App／Worker 界面核验</a></p>
<div class="shots"><img src="browser/desktop-compound.png" alt="加工试炼：固定预算、各配方 E／Y 与加工分析"><img src="browser/mobile-compound.png" alt="移动视口的加工试炼与绘图界面"></div>
<p class="small">演示页面只提供研究权限，墨水库存为零，存档保存在内存中。试画和提交使用虚拟预算；保存正式作品仍按真实墨水结算。回放没有领取试炼奖励，也没有计入完整重开恢复、人工绘图和长期清洗费用；这些数字不是玩家总耗时或理论下限。</p></main></html>`
writeFileSync(out+'/gallery.html',html+'\n')
console.log(JSON.stringify(summary))
