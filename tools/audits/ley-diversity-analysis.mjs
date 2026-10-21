/** Production ablations and conservative, geometry-based family summaries.
 * These are diagnostics, never an objective used by the search. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {profiles} from './ley-diversity-profile.mjs'
import {geometry,dist} from './ley-diversity-geometry.mjs'
import {LAWS,lawFacts,settle,SCHEMES} from './ley-diversity-rules.mjs'
const dir=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-diversity'),data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))).toString())
export function structuralClass(c) {
  const centres=[]
  for(const g of c.facts.groups)if(!centres.some(p=>dist(p,g.c)<.02))centres.push(g.c)
  const enclosed=c.faces.reduce((s,f)=>s+f.occupants.length,0),cut=c.nodes.filter(n=>n.valid&&n.cut).length
  const mode=enclosed>=14?'围合':cut>=14?'贯穿':'混合'
  if(centres.length>1)return `${centres.length}组局部环列/${mode}`
  if(c.facts.groups.length>1)return `${c.facts.groups.map(g=>g.members.length).sort((a,b)=>a-b).join('+')}层环列/${mode}`
  if(c.facts.groups.length===1)return `${c.facts.groups[0].members.length}位单组轮列/${mode}`
  return enclosed>=14?'多面围合/无完整轮列':'混合结构/无完整轮列'
}
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-diversity/analysis-vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const {scenarios}=await profiles(server),candidates=new Map(data.candidates.map(c=>[c.id,c])),rows=[]
  for(const run of data.runs) {
    const scene=scenarios.find(s=>s.id===run.scenario),scheme=SCHEMES.find(s=>s.id===run.scheme),c=candidates.get(run.crossWinner),weights=scheme.weights
    const factors=c.permutation.map(i=>c.settlements[run.scheme].factors[i]),score=scene.objective(scene.fast(factors))
    const lawAblation=LAWS.map(l=>{
      const w=weights?.[l.id]??[l.g,l.m,l.T],without=c.permutation.map((site,j)=>{
        const q=c.settlements[run.scheme].values[site][l.id],f=factors[j]
        return {gen:f.gen-q*w[0],m:f.m-q*w[1],T:f.T-q*w[2]}
      })
      return {law:l.id,participants:c.settlements[run.scheme].values.filter(v=>v[l.id]>0).length,
        retainedOutput:Math.exp(scene.objective(scene.fast(without))-score)}
    })
    const curveAblation=c.geometry.curves.map((curve,i)=>{
      const g={...c.geometry,curves:c.geometry.curves.filter((_,j)=>j!==i)},a=geometry(g),f=settle(lawFacts(g,a),a,run.scheme)
      const output=scene.fast(c.permutation.map(site=>f.factors[site])),delta=scene.objective(output)-score
      return {curve:i,type:curve.type,outputRelative:Math.exp(delta),logDifference:delta}
    })
    const classes=new Map()
    for(const row of run.ranking) {
      const candidate=candidates.get(row.candidate),key=structuralClass(candidate)
      if(!classes.has(key))classes.set(key,{class:key,candidate:row.candidate,ratioToBest:row.ratioToBest,valid:candidate.valid,overlaps:candidate.overlaps})
    }
    const bestValid=run.ranking.find(r=>candidates.get(r.candidate).valid===20)
    const naive=run.ranking.find(r=>r.candidate===run.naive),optimized=run.ranking.find(r=>r.candidate===run.optimized)
    rows.push({scenario:run.scenario,scheme:run.scheme,winner:c.id,structure:structuralClass(c),factor:Math.exp(score),
      naiveToBest:1/naive.ratioToBest,optimizedToBest:1/optimized.ratioToBest,valid:c.valid,overlaps:c.overlaps,budget:c.budget,
      bestAllValidInPool:bestValid,nearOptimalClasses:[...classes.values()].filter(c=>c.ratioToBest>=.95),classes:[...classes.values()],
      lawAblation,curveAblation,zeroMarginalCurves:curveAblation.filter(a=>Math.abs(a.logDifference)<1e-10).length,
      improvingDeletions:curveAblation.filter(a=>a.logDifference>1e-9)})
  }
  const report={scope:'Post-search diagnostics of the retained pool and exact single-curve deletion/law ablations. Classes describe detected geometry, not seed names. These coarse classes are not a graph-isomorphism proof, do not count node relabeling as new shapes, and are not a beauty score. The 95% band is an observation threshold, not a chosen game balance target. Filtering valid=20 only re-ranks the pool; it is not a separate hard-constraint geometry search.',rows}
  writeFileSync(resolve(dir,'analysis.json'),JSON.stringify(report,null,2)+'\n')
  const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:3}),resultTable=data.scenarios.map(s=>`| ${s.name} | ${data.schemes.map(sh=>{const r=rows.find(r=>r.scenario===s.id&&r.scheme===sh.id);return `${r.structure}；×${fmt(r.factor)}`}).join(' | ')} |`).join('\n')
  const coefficients=LAWS.map(l=>{const d=SCHEMES.find(s=>s.id==='balanced').weights[l.id];return `| ${l.name} | ${l.condition} | ${[l.g,l.m,l.T].join(' / ')} | ${d.join(' / ')} |`}).join('\n')
  const contrasts=rows.filter(r=>r.scheme==='balanced').map(r=>{
    const bestOther=r.classes.find(c=>!c.class.startsWith('10+10'))
    return `| ${data.scenarios.find(s=>s.id===r.scenario).name} | ${r.structure} | ${fmt(r.naiveToBest)}倍 | ${fmt((r.optimizedToBest-1)*100)}% | ${bestOther?`${bestOther.class}（有效${bestOther.valid}/20），${fmt(bestOther.ratioToBest*100)}%`:'未保留其他结构'} |`
  }).join('\n')
  const bad=data.candidates.filter(c=>c.valid<20),totalUnusableWinners=rows.filter(r=>r.valid<20).length
  const readme=`# 阵位图：多阵律、曲线与不同生产需求的搜索

2026-10-22。独立实验；正式游戏规则、版本、研究费用和玩家存档均未修改。

[打开交互图集](gallery.html)。默认展示终局综合产出，可切换八种生产需求、四组方案、朴素／模板／自由搜索阶段及各起始家族赢家。所有轮廓和阵位均为真实搜索坐标，原生阵图缩略图来自前次实验；没有挑选更漂亮的次优图替换赢家。

## 判断

**本轮尚不能确认“高数值自然导向好看且多样”。丰富阵律能组织出清晰的圆环、径向骨架和围合分区，但继续优化会集中到通用模板，并可能削弱整体均衡。**

- A允许局部关系叠加，得到双环骨架后仍会为了收益增加不协调的圆和穿心线；这些附加轮廓往往确实增加产出，不能只通过渲染隐藏。
- B按完整组和实际区域结算，整体骨架更清楚。多数需求收敛为两层各十个阵位的环列，贯穿型与围合型有所取舍。
- C额外奖励参与规模，进一步偏向覆盖全场的大环列，并没有自动增加有效路线。
- D在B基础上提高围合、共室、环域、错位的收益，能够把高收益从穿心结构转向围合结构，但仍以双环为主。部分粗搜分支会牺牲不重要阵位的位置资格；最终32组赢家中有${totalUnusableWinners}组仍有无效阵位。原始记录保留了${bad.length}个含无效阵位的候选，家族浏览器也保留取巧分支。

以终局综合需求的D方案为例，模板之后继续优化还能提高${fmt((rows.find(r=>r.scheme==='balanced'&&r.scenario==='end-balanced').optimizedToBest-1)*100)}%。观察实际赢家，圈组偏移、分隔取舍及设施分配带来了收益，却没有同步提高全图对称与视觉均衡。因此不能只用“检测到完整轮列”代替对最高收益图形本身的判断。

因此，本轮是“几何关系能够引导构图”的正面证据，也是“十五条阵律仍可能组成一个通用模板”的反例。四组方案都不应直接作为已经完成平衡的正式版本。

## 公平比较的边界

- 母阵半径1，统一子阵占位半径${data.radius}；关系容差${data.tolerance}。这是实验取值，不是正式尺寸决定。
- 共20处阵位；直线耗1份预算、整圆耗2份，总计18。母阵外框固定，不另收费。整圆可偏心，超出母阵部分被裁切；不提供任意自由曲线。
- 子阵占位全部位于母阵内，且与其他占位不发生超容差重叠，才可取得任一外部阵律收益。重叠两方均失去资格；**基础生产仍保留**，因此可以观察到“牺牲少数位置资格”的取巧解，不能把这当作无问题的美观构筑。
- 判定只看阵位位置、统一圆形占位、直线和整圆。阵图内部结构、方向、色彩、蓝图名称和种子家族标签均不参与。
- 每个生产场景内固定阵图、角色数量、设施连接、研究、升级和重置历史；只搜索外部几何与设施的位置分配。不同场景之间允许明确列出的生产链差别。
- 三条原地脉关系以候选阵律重新结算；旧地脉与具名构型倍率不再另外相乘。不能把本实验说成对当前收益与旧布局完全兼容的增补。

## 四组方案与完整数值

A、B、C使用同一组系数；D只修改系数，不修改B的判定。

- A：局部共圆、一般相切环、局部边界相切和未切净的透镜关系可以分别叠加；共室仍须是真实完整入驻的基本面。局部环域只要求两条同心圆之间有阵位，不要求切分后的面仍有孔。
- B：共圆需完整等角组；闭切需不分叉的完整等角环；边界相切需至少三个方向包围且不被切开；共室需等距直列或完整等角组；环域与透镜须满足真实基本面条件。
- C：B的每份证明再乘以 sqrt(该证明实际受益阵位数/20)。该版用于检验“大范围参与”是否反而压制局部组合，不把这个系数视为已确定设计。
- D：B的几何条件，采用下表右列系数。调整动机是首轮双环同时取得多项倍率奖励，并非逐个需求事后指定某种图案胜出。

每条阵律、每处阵位只取自己最强的一份证明，不按多个微型组无限相乘。三种因子分别为：

\`\`\`text
生成因子 = 1 + Σ(产出系数 × 本阵位该阵律强度)
倍率因子 = 1 + Σ(倍率系数 × 本阵位该阵律强度)
吞吐因子 = 1 + Σ(吞吐系数 × 本阵位该阵律强度)
\`\`\`

它们进入真实生成速率、原生增幅倍率和容量，再经过真实随流承载、串联深度衰减、分流、凝华、灵感和融合设施。三个因子不是最终资源收益的直接乘积。

| 阵律 | 条件 | A/B/C系数：产出 / 倍率 / 吞吐 | D系数：产出 / 倍率 / 吞吐 |
| --- | --- | --- | --- |
${coefficients}

具体强度：共线为 min(3,支撑数−2)/3；交汇为 min(3,不同方向数−1)/3；比例间距为合格连续间距对占比（比值相对误差4%）；边界相切为 min(3,不同接触方向数)/3。独室为 min(1,2×sqrt(阵位圆面积/基本面面积))。共界为 min(1,4×同一面对的全部共界长度/max(两侧周长))，点接触不计。其余成立时强度为1。相切与交汇方向至少相隔15度。

同一对层的对位、错位互斥；不同层对可以分别成立。穿心与该位置的完整围合冲突，连续环域与切开它的分区冲突，独室与同一面的多阵共室冲突。原型允许这些局部取舍在不同区域组合，没有研究分支的全局强制互斥。

## 生产场景

作弊码配置来自真实 executeTestCode(new Game(),'whosyourdaddy')，不是手填满研究数据。保持五种赠送生成阵和赠送同心增幅阵；十源十级链分别测试魔力、以太与综合需求。

终局配置来自此前实际购买的战役终局检查点，补满当前普通世界研究与有界升级，保留已付无限升级和重置历史；无限吞吐升级为${data.earned.upgrades['u.ampT']}级。它是明确的研究全满比较环境，不是本轮重新跑过付费战役。分别测试：十源十级链的综合／魔力／以太需求、十六源四级链、十四源三路并行各两级链。

综合目标为魔力产出比与以太产出比的几何平均。每个比值的分母都是**本场景在没有外部加成时的原生生产**；不同研究投资、蓝图和方案之间的倍数不能解释为通关时间或版本平衡。

| 生产需求 | A局部累加 | B完整组 | C规模权重 | D收益再分配 |
| --- | --- | --- | --- | --- |
${resultTable}

## D方案的进一步比较

“其他结构”来自最终检测结果，不按起始种子名统计。这里按环列数量、成员数和贯穿／围合作保守归类，无法替代完整图同构或人工美感判断。5%区间只是观察阈值。

| 需求 | 实际赢家 | 朴素到最佳 | 模板后再提升 | 最佳非10+10结构相对赢家 |
| --- | --- | --- | --- | --- |
${contrasts}

原始记录保留花瓣种子、单环、双环、局部环列、格构、随机点云、重叠点云和旧规则赢家。部分花瓣或三角种子最终已经变成分层环列，不能据种子标签声称发现了新的有效流派。

## 搜索、独立验证与局限

- 固定随机种子${data.seed}，${data.seedTemplates}个初始候选；共${data.evaluations.toLocaleString('zh-CN')}次生产评估、${data.geometryEvaluations.toLocaleString('zh-CN')}次几何计算。这包括位置分配、重复候选、交叉复算和局部收尾，**不是相同数量的独立阵图**。
- 每个场景／方案独立进行模板与分配优化、多家族自由变异。自由变异含位置抖动、整体变换、加减线与圆、切点／穿心吸附和相切位置提议。最终候选再跨全部场景重排，并通过删轮廓和交换设施位置收尾。数值相同时优先节省绘制预算；没有额外的美观排序。
- 等角、对位等是候选游戏规则本身，已进入生产计算；“不额外按美观排序”不表示这些规则不偏爱几何秩序。
- ${data.nativeChecks}次原生完整蓝图核对、${data.gameRateChecks}个 Game.rate 资源读数，最大相对误差${data.maxRelativeError.toExponential(3)}。不以平均几何倍率代替最终产出。
- 真实直线／圆弧半边结构识别基本面、孔域、面积和共界，不把圆周采样段当作额外边。独立检查覆盖解析面积样例、占位采样、栅格无跨界路径、旋转、重编号和重复描画；详见 checks.json。面积分区误差上限${data.areaPartition.maxAreaError.toExponential(3)}；近切数值判据在1e−10平方距离量级，远小于阵位关系容差。
- 原型检测器在开发核验中修正了框圆选择、近似等角组相位、射线经过共享顶点和近切边排序问题；已保留坐标反例。此处仅交付修正后重新搜索、通过核验的结果，不能把修复前结果当设计证据。
- 有界搜索不证明全局最优；保留池中的替代结构落后，也不证明该家族不存在更强构筑。绘图操作便利性、成长解锁、费用、旧布局迁移及新规则完整战役均未验收。

## 建议

保留“外部阵律可以组合、局部几何条件形成取舍”的方向，并优先采用真实区域和完整组的证明方式。下一轮应处理加成高度相关的问题：当前双环能一次取得多项同向增益，其他形式虽有更多条目，却缺少足够独立的优势。简单增加条目或全局参与权重都未解决它。

在继续设计新加成前，应明确无效占位是否允许维持基础生产，以及不同结构如何在共同预算下竞争。本轮未替用户决定正式布局约束，也没有为了让图片好看而禁止搜索中的不利分支。

## 复现

\`\`\`powershell
node tools/audits/ley-diversity-search.mjs
node tools/audits/ley-diversity-checks.mjs
node tools/audits/ley-diversity-analysis.mjs
node tools/audits/ley-diversity-gallery.mjs
# 另一个终端，或复用现有本地服务：
pnpm exec vite --host 127.0.0.1 --port 4189 --strictPort
node tools/audits/ley-diversity-browser.mjs
\`\`\`

已有相同输入的压缩记录时，可用 --refine-existing 只恢复局部收尾与交叉复算；程序核对几何、阵律、生产输入和模板工具的源文件散列，不会用旧检测结果冒充重新搜索。

search.json.gz 为完整、无损压缩记录，summary.json 为可直接阅读的摘要，analysis.json 为删律／删轮廓及替代结构诊断。layouts 中的坐标仅供实验复核，不是正式游戏可导入的曲线存档。
`
  writeFileSync(resolve(dir,'README.md'),readme)
  console.log(JSON.stringify({cases:rows.length,improvingDeletions:rows.filter(r=>r.improvingDeletions.length).map(r=>({scenario:r.scenario,scheme:r.scheme,deletions:r.improvingDeletions})),
    finalBalanced:rows.filter(r=>r.scheme==='balanced').map(r=>({scenario:r.scenario,structure:r.structure,factor:r.factor,valid:r.valid,overlaps:r.overlaps,near:r.nearOptimalClasses.length}))},null,2))
}finally{await server.close()}
