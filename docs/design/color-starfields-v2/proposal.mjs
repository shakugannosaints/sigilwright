/** Design data only. Never imported by src/ or the live save format. */
export const stages={iv0:'第四章·曲线入门',iv1:'第四章·共鸣与调谐',iv2:'第四章·复合曲线',v0:'第五章·地脉',v1:'第五章·完整传递',vi0:'第六章·作品二',vi1:'第六章·作品四',vi2:'第六章·作品六',post:'毕业后·研修',extreme:'毕业后·极限'}
export const stageOrder=Object.keys(stages)
export const branches={source:'来源与墨色',structure:'交融与结构',reference:'母子引用',amplifier:'增幅与吞吐',quota:'共享额度'}
export const charts={stardust:{name:'星尘星空',currency:'星尘',subtitle:'用熟悉的阵核学习颜色，让放大回路开始受益。'},crown:{name:'冕晶星空',currency:'冕晶',subtitle:'沿着交融、引用与吞吐，继续发展已有的用法。'},seal:{name:'律印星空',currency:'律印',subtitle:'完成作品中的综合应用，再进入毕业后的长期研究。'}}
const nodes=[]
const add=(key,name,chart,branch,stage,xy,requires,research,effect,value,description,flags=[],cost='中')=>{
  const n={id:'draft.'+key,key,name,chart,branch,stage,x:xy[0],y:xy[1],requires:requires.map(k=>'draft.'+k),research,flags,effect,value,description,costPolicy:cost}
  nodes.push(n);return n
}
// Source coefficients are cumulative targets, never per-node multiplicative gains.
add('d.entry','初染', 'stardust','source','iv0',[-210,205],[],['r.sub.curve'],'source',.15,'炎墨与整条描线；同色成核系数 0.15。入门额度为 8。',[],'入门')
add('d.earth','磐墨','stardust','source','iv1',[-375,100],['d.entry'],['r.sub.follow','r.square'],'color','earth','开放磐墨；只增强已成立的对应来源。')
add('d.water','潮墨','stardust','source','iv1',[-405,-65],['d.entry'],['r.sub.resonance','r.hex'],'color','water','开放潮墨，可补染炎核构图中的真实潮阵核。')
add('d.wind','岚墨','stardust','source','iv2',[-205,-210],['d.entry'],['r.spiral','r.segment'],'color','wind','开放岚墨；不要求买齐磐、潮墨。')
add('d.source1','色泽初研','stardust','source','iv2',[-5,75],['d.entry'],['r.cycloid'],'source',.30,'同色成核／阵核区域的共同来源系数提高到 0.30，描线与填色仍择优。')
add('d.source2','色泽续研','stardust','source','v0',[165,-95],['d.source1'],['r.ley2'],'source',.45,'来源系数提高到 0.45；只发展来源分支，不预付其他未来阵律的等级。')
add('d.region','区域填色','stardust','source','iv2',[-75,465],['d.entry'],['r.rose'],'tool','fill','开放区域填色与阵核区域；继承本来源分支的已购系数，与描线取较强项。')
add('d.section','分段描线','stardust','source','iv1',[120,370],['d.entry'],['r.sub.depth3'],'tool','section','开放路径分段与精确区间，支持共享边上的颜色取舍。')
add('d.q12','配色扩容Ⅰ','stardust','quota','iv1',[-345,565],['d.entry'],['r.ins4'],'quota',12,'共享额度提高到 12；维持既有第二档二维收益封顶。')
add('d.amp1','同色初响','stardust','amplifier','iv1',[75,695],['d.entry'],['r.sub.resonance'],'ampCapacity',.20,'同色相邻同心圆：固定吞吐系数 0.20，即满分时固定吞吐 ×1.20。无需环带工具。',[],'入门')
add('d.amp2','同色续响','stardust','amplifier','iv2',[305,825],['d.amp1'],['r.cycloid'],'ampCapacity',.30,'固定吞吐系数提高到 0.30；不增加几何增幅倍率。')
add('d.fusion0','交融试色','stardust','structure','v0',[-175,830],['d.region'],['r.ley','r.fusion'],'fusionRegion',.15,'交融区域系数 0.15，并开放交融环带工具；对应产物墨色在冕晶星群按需购买。')
add('d.reference0','色契初识','stardust','reference','v0',[1035,65],['d.section'],['r.sub.inscription'],'reference',.03,'开放低强度母子色契，系数 0.03；同一路径仍只取最强一份，不逐层叠乘。')

add('c.steam','汽墨','crown','structure','v0',[-400,155],['d.fusion0','d.water'],['r.amp.9'],'color','steam','开放汽墨，前置仅为组成它的炎、潮墨色。')
add('c.magma','熔墨','crown','structure','v0',[-285,-15],['d.fusion0','d.earth'],['r.sub.inscription'],'color','magma','开放熔墨；对应炎、磐来源。')
add('c.thunder','霆墨','crown','structure','v1',[-65,-185],['d.fusion0','d.water','d.wind'],['r.amp.11'],'color','thunder','开放霆墨；对应潮、岚来源。')
add('c.dust','砂墨','crown','structure','v1',[170,-275],['d.fusion0','d.earth','d.wind'],['r.sub.depth5'],'color','dust','开放砂墨；对应磐、岚来源。')
add('c.fusion1','交融调色','crown','structure','v1',[-225,345],['d.fusion0'],['r.amp.11'],'fusionRegion',7/30,'交融区域系数提高到 0.2333；满覆盖局部交融倍率为 1.2333。')
add('c.fusion2','交融精研','crown','structure','vi0',[-375,525],['c.fusion1'],['r.sub.follow3'],'fusionRegion',19/60,'交融区域系数提高到 0.3167；不同时提高来源、引用或增幅。',['ability.subWorks2'])
add('c.boundary0','边界辨色','crown','structure','v1',[-130,660],['c.fusion1'],['r.sub.follow2'],'boundary',.10,'开放来源位置环带工具与边界分段阵律，边界系数 0.10；工具与收益一并取得。')
add('c.reference1','色契相承','crown','reference','v1',[1030,40],['d.reference0'],['r.sub.full'],'reference',.15,'母子色契系数提高到 0.15，沿用当前阶段引用封顶。')
add('c.reference2','色契精研','crown','reference','vi0',[1210,205],['c.reference1'],['r.sub.follow3'],'reference',.255,'母子色契系数提高到 0.255，整条路径仍择强。',['ability.subWorks2'])
add('c.amp3','同色调谐','crown','amplifier','v0',[1100,505],['d.amp2'],['r.ley2'],'ampCapacity',1,'固定吞吐系数提高到 1，即满分固定吞吐 ×2。')
add('c.amp4','同色共鸣','crown','amplifier','v1',[935,725],['c.amp3'],['r.sub.full'],'ampCapacity',3,'固定吞吐系数提高到 3，即满分固定吞吐 ×4。')
add('c.amp5','同色深研','crown','amplifier','v1',[1180,880],['c.amp4'],['r.sub.depth5'],'ampCapacity',5,'固定吞吐系数提高到 5；中段强度仍需实际路线校准。',[],'大')
add('c.source3','来源共鸣','crown','source','v1',[440,-190],['d.source2'],['r.sub.depth5'],'source',.60,'来源系数提高到 0.60，四种基础墨色按实际已购权益生效。')
add('c.source4','来源精研','crown','source','vi0',[675,-290],['c.source3'],['r.sub.follow3'],'source',.75,'来源系数提高到 0.75，等于当前八级精研的来源系数。',['ability.subWorks2'])
add('c.q18','配色扩容Ⅱ','crown','quota','v1',[35,870],['d.q12'],['r.amp.11'],'quota',18,'共享额度提高到 18，保留当前第三档封顶。')
add('c.q26','配色扩容Ⅲ','crown','quota','vi0',[270,975],['c.q18'],['r.sub.follow3','r.amp.eff.5'],'quota',26,'共享额度提高到 26，保留当前第四档封顶。',['ability.subWorks2'])
add('c.sym0','分色成序','crown','structure','vi0',[940,-185],['d.entry'],['r.sub.follow3','r.amp.eff.5','r.symcap2'],'symmetry',.05,'开放分色对称，先用 0.05 的低系数学习完整单元与环上位置对应。',['ability.subWorks2'],'入门')
add('c.sym1','分色调和','crown','structure','vi1',[1190,-80],['c.sym0'],['r.sub.follow3'],'symmetry',41/60,'分色对称系数提高到 0.6833；仍要求真实单元对应与供给平衡。',['album.3.3'])

add('s.source5','来源深研','seal','source','post',[-100,-170],['c.source4'],['r.sub.follow4'],'source',.90,'来源系数提高到 0.90，作为毕业后的来源分支研究。',['ending'],'长期')
add('s.source6','来源极研','seal','source','extreme',[-330,-315],['s.source5','s.q48'],['r.sub.follow4'],'source',1.05,'来源系数达到现有十二级上限 1.05。',['ending'],'极限')
add('s.fusion3','交融极研','seal','structure','extreme',[-425,5],['c.fusion2','s.q48'],['r.sub.follow4'],'fusionRegion',.40,'交融区域系数达到现有十二级上限 0.40。',['ending'],'极限')
add('s.boundary1','边界精研','seal','structure','vi2',[-375,235],['c.boundary0'],['r.sub.follow4'],'boundary',7/30,'边界分段系数提高到 0.2333，等于当前八级精研的边界系数。',['album.5.3'])
add('s.boundary2','边界极研','seal','structure','extreme',[-435,430],['s.boundary1','s.q48'],['r.sub.follow4'],'boundary',.30,'边界分段系数达到现有上限 0.30。',['ending'],'极限')
add('s.reference3','色契深研','seal','reference','vi2',[1120,120],['c.reference2'],['r.sub.follow4'],'reference',101/300,'母子色契系数提高到 0.3367，等于当前八级精研的引用系数。',['album.5.3'])
add('s.reference4','色契极研','seal','reference','extreme',[1350,5],['s.reference3','s.q48'],['r.sub.follow4'],'reference',.50,'母子色契系数达到现有上限 0.50，仍受阶段封顶约束。',['ending'],'极限')
add('s.amp6','同色圆成','seal','amplifier','vi2',[1040,715],['c.amp5'],['r.sub.follow4','r.amp.16'],'ampCapacity',9,'固定吞吐系数提高到 9，与当前毕业时八级精研对应。',['album.5.3'],'大')
add('s.amp7','同色深研','seal','amplifier','post',[1250,830],['s.amp6','s.q36'],['r.sub.follow4'],'ampCapacity',11,'固定吞吐系数提高到 11，对应原十级精研。',['ending'],'长期')
add('s.amp8','同色极研','seal','amplifier','extreme',[1420,1010],['s.amp7','s.q48'],['r.sub.follow4'],'ampCapacity',13,'固定吞吐系数达到原十二级上限 13，满分固定吞吐 ×14。',['ending'],'极限')
add('s.follow0','异色初随','seal','amplifier','vi0',[780,585],['c.amp4','d.water'],['r.sub.follow3'],'ampFollow',.10,'开放异色跟随，系数 0.10；新增输出受输入比例、共享吞吐和串联限制。',['ability.subWorks2'],'入门')
add('s.follow1','异色调谐','seal','amplifier','vi1',[705,815],['s.follow0'],['r.sub.follow3'],'ampFollow',.50,'异色跟随系数提高到 0.50；此数值是额外输出上限系数，不是整条产线 ×1.5。',['album.3.3'])
add('s.follow2','异色共鸣','seal','amplifier','vi2',[900,1035],['s.follow1'],['r.sub.follow4','r.amp.16'],'ampFollow',.90,'异色跟随系数提高到 0.90，与原毕业时八级精研对应。',['album.5.3'],'大')
add('s.follow3','异色极研','seal','amplifier','extreme',[1150,1160],['s.follow2','s.q48'],['r.sub.follow4'],'ampFollow',1.30,'异色跟随系数达到原十二级上限 1.30。',['ending'],'极限')
add('s.sym2','分色圆成','seal','structure','vi2',[905,-195],['c.sym1'],['r.sub.follow4'],'symmetry',79/60,'分色对称系数提高到 1.3167，与当前八级精研对应。',['album.5.3'],'大')
add('s.sym3','分色极研','seal','structure','extreme',[1180,-300],['s.sym2','s.q48'],['r.sub.follow4'],'symmetry',1.95,'分色对称系数达到 1.95；与来源组合的最终来源倍率仍封顶 ×4。',['ending'],'极限')
add('s.q36','配色扩容Ⅳ','seal','quota','post',[230,920],['c.q26'],['r.sub.follow4'],'quota',36,'共享额度提高到 36，保留当前第五档封顶。',['ending'],'长期')
add('s.q48','配色扩容Ⅴ','seal','quota','extreme',[455,1110],['s.q36'],['r.sub.follow4','r.elements.sample.fireWaterWind','r.elements.sample.earthWaterWind'],'quota',48,'完成雾、壤样本研究后开放额度 48，保留最终封顶；用真实材料研究约束极限段，固定律印账单待校准。',['ending'],'极限')
add('s.aether','玄墨','seal','source','post',[350,-285],['d.entry'],['r.sub.follow4','r.pent'],'color','aether','毕业后开放玄墨；不提前到第四章。',['ending'],'长期')
const extra=[
 ['fireWind','燎墨',[-105,565],['d.entry','d.wind']],
 ['earthWater','泽墨',[-245,755],['d.earth','d.water']],
 ['fireEarthWater','陶墨',[60,650],['d.entry','d.earth','d.water']],
 ['fireEarthWind','烬墨',[160,435],['d.entry','d.earth','d.wind']],
 ['fireWaterWind','雾墨',[395,590],['d.entry','d.water','d.wind']],
 ['earthWaterWind','壤墨',[470,775],['d.earth','d.water','d.wind']],
]
for(const [e,name,xy,parents]of extra)add('s.'+e,name,'seal','source','post',xy,['d.fusion0',...parents],['r.elements.sample.'+e],'color',e,'完成毕业后对应生产许可与真实材料研究后购买；不取代原有许可或材料账单。',['ending'],'长期')
export const proposal=nodes
export const notes={status:'设计稿，未接入游戏',scope:'本轮只定节点分配、依赖与布局；候选系数未完成经济路线校准，固定价格待报价。',
  accumulation:'同一能力的节点写入累计目标值，取最大值，不把各档目标相加或叠乘。来源描线与填色仍择优；引用路径仍择强。',
  sharedRefinement:'新档改为分支专精，不把一次共同精研预付到全部未来阵律；旧档保留各阵律已支付的等级与未来等级凭据。',
  caps:'额度仍为 8/12/18/26/36/48，最高来源倍率 ×4；七条阵律的十二级系数上限不变。',
  pricing:'每星位最终使用固定本币账单。通过合法检查点离线报价，不按玩家实时收入定价；本稿费用标为入门/中/大/长期/极限，均非已定价格。'}
