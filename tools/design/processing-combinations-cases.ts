import {circle,type CurvedCase} from './processing-curved'
import {fit,petals,nested,layered,alternated,woven,addInterior,satellites} from './processing-combinations'

export interface CombinationCase extends CurvedCase {palette?:string;cluster?:{parent:number;inner:number;count:number};inkRotation?:{from:number;to:number;degree:number}}
const base=(id:string,name:string,route:string,shapes:CurvedCase['shapes'],note:string,recipe:CurvedCase['recipe']='fire',paint:CurvedCase['paint']='flat',palette?:string):CombinationCase=>({id,name,route,shapes,note,recipe,paint,palette,stage:6,budget:400})
const round=()=>[...fit(petals(8,'circle',.76),.95),circle(.98)]
const leaf=()=>[...fit(petals(8,'leaf'),.95),circle(.98)]
export function combinationCases():CombinationCase[]{return [
  base('eight-base','复合① 单层八瓣','八瓣复合',round(),'作为同墨量的单层起点。'),
  base('eight-full','复合② 内层占孔过满','八瓣复合',nested(8,8,'circle',.95),'加入内层，但其外接范围占父孔 95%，余量太少。'),
  base('eight-clear','复合③ 留出层间余量','八瓣复合',nested(8,8,'circle',.8),'保留相同瓣数，缩小内层。'),
  base('eight-balanced','复合④ 配合工作量与余量','八瓣复合',nested(8,8,'circle',.65),'继续调整尺度；保持内外对位，偏向加工速度。'),
  base('eight-middle','复合⑤ 转动内层 11.25°','八瓣复合',nested(8,8,'circle',.65,Math.PI/16),'同一层间尺度，降低速度以提高原料利用率。'),
  base('eight-stagger','复合⑥ 转动内层 22.5°','八瓣复合',nested(8,8,'circle',.65,Math.PI/8),'原料紧缺时的分支；供料充足时可转回对位。'),

  base('mixed-small','混编① 细叶与小圆交替','圆叶混编',alternated(.28,.65,.24),'圆与弧叶交替构成闭合轮廓，不附加图元名称奖励。'),
  base('mixed-circle','混编② 调整圆的大小','圆叶混编',alternated(.38,.65,.24),'只增大圆；吞吐提高但利用率下降，供料紧缺时未必值得。'),
  base('mixed-bulge','混编③ 增加弧叶鼓度','圆叶混编',alternated(.38,.65,.32),'改变弧叶边界及交角。'),
  base('mixed-extended','混编④ 调整弧叶长宽比','圆叶混编',alternated(),'延长弧叶，形成四圆与四旋叶交替的环列。'),
  base('mixed-interior','混编⑤ 组织内层工作域','圆叶混编',addInterior(alternated(),8,'circle',.4),'在真实中央孔域内加入八瓣工作域。'),
  base('mixed-balanced','混编⑥ 调整内层尺度','圆叶混编',addInterior(alternated(),8,'circle',.6),'同瓣数调整尺寸，而不是继续增加层数。'),

  base('woven-start','编织① 对位的圆与细叶','双环编织',woven(.55,.16,0),'重合瓣位干扰中央孔域；保留作为初始欠优化稿。'),
  base('woven-phase','编织② 错开两组瓣位','双环编织',woven(.55,.16,Math.PI/6),'只旋转弧叶组 30°，让两组轮廓交替。'),
  base('woven-bulge','编织③ 改善交织宽度','双环编织',woven(.55,.24,Math.PI/6),'增加弧叶鼓度，改善交角与共有域。'),
  base('woven-full','编织④ 配合圆弧与叶弧','双环编织',woven(.55,.32,Math.PI/6),'继续增加鼓度，得到完整的花状编织。'),
  base('woven-inner','编织⑤ 加入内层环列','双环编织',addInterior(woven(.55,.32,Math.PI/6),8,'circle',.6),'从中央孔域承载新工作域；不绘制功能节点或箭头。'),

  base('colors-flat','配色① 全图汽墨','颜色编排',round(),'同配方、同总墨量的全成品色基准。','steam'),
  base('colors-block','配色② 原料色分为两组','颜色编排',round(),'共有弧为汽墨，外露弧分为四炎与四潮。','steam','roles','00001111'),
  base('colors-pairs','配色③ 每两瓣交替原料色','颜色编排',round(),'调整炎墨和潮墨的位置，保持各色数量相同。','steam','roles','00110011'),
  base('colors-alternate','配色④ 逐瓣交替原料色','颜色编排',round(),'另一种同效构图；更均匀的视觉秩序无需额外美感倍率。','steam','roles','01010101'),
  base('colors-leaf','配色⑤ 同配方弧叶分支','颜色编排',leaf(),'同总墨与外接范围，比较圆列吞吐与弧叶节墨。','steam','roles','01010101'),

  ...[0,4,6,8].map((inner,i)=>({...base('cluster-'+inner,['群组① 三座八瓣花阵','群组② 各孔域容纳四瓣','群组③ 改为六瓣内层','群组④ 改为八瓣内层'][i],'多孔复合',satellites(3,.44,.5,Math.PI/8,inner,8),'三组共同位于外缘内；各层按实际孔域与面积结算。'),cluster:{parent:8,inner,count:3}})),
  {...base('cluster-small','对照·缩小三座花阵','多孔复合',satellites(3,.24,.5,0,0,8),'相同墨量下，缩小轮廓会损失有效工作面积。'),cluster:{parent:8,inner:0,count:3}},

  ...[.36,.46,.56].map((ratio,i)=>base('deep-'+i,'层叠'+['①','②','③'][i]+' 调整十二瓣外层','多层环域',layered([{n:12,ratio},{n:8,ratio:.55,size:.65}]),'内层不变，逐步调整外层圆的半径比例。')),
  base('deep-four','层叠④ 加入四瓣第三层','多层环域',layered([{n:12,ratio:.56},{n:8,ratio:.55,size:.65},{n:4,ratio:.8,size:.65}]),'保留弱收益结果，检查第三层是否形成足够改图理由。'),
  base('deep-eight','层叠⑤ 改为八瓣第三层','多层环域',layered([{n:12,ratio:.56},{n:8,ratio:.55,size:.65},{n:8,ratio:.8,size:.65}]),'层数和对应更多，不保证同时提高速度与节墨。'),

  base('four-align','异瓣① 八瓣外层与四瓣对位','异瓣对应',nested(8,4),'整除瓣数仍有明确的对位关系。'),
  base('four-stagger','异瓣② 四瓣内层交错','异瓣对应',nested(8,4,'circle',.7,Math.PI/8),'相同四瓣内层在速度与利用率间取舍。'),
  base('five-align','异瓣③ 改为五瓣内层','异瓣对应',nested(8,5),'瓣位均匀分布到不同父瓣，对位增益可能相互抵消。'),
  base('five-turn','异瓣④ 五瓣内层转动','异瓣对应',nested(8,5,'circle',.7,Math.PI/8),'保留收益几乎不变的对照，不把无效自由度当成深度。'),
  base('six-align','异瓣⑤ 六瓣内层对照','异瓣对应',nested(8,6),'检查另一组非整除瓣数。'),
  base('six-turn','异瓣⑥ 六瓣内层转动','异瓣对应',nested(8,6,'circle',.7,Math.PI/8),'均匀单色条件下，旋转倾向同样抵消。'),

  base('mapped-gray','分界① 双层全图汽墨','界映配色',nested(8,8,'circle',.65),'同几何的全成品色起点。','steam'),
  base('mapped-align','分界② 区分原料弧与共有弧','界映配色',nested(8,8,'circle',.65),'两层按真实边界分色，内外对位。','steam','roles'),
  ...[27,22.5,21].map((degree,i)=>({...base('mapped-'+i,'分界'+['③','④','⑤'][i]+' 内层转动 '+degree+'°','界映配色',nested(8,8,'circle',.65),'同时转动内层几何与实际墨迹；几何交错与颜色对应需要配合。','steam','roles'),inkRotation:{from:8,to:16,degree}})),
  base('odd-gray','奇瓣① 五瓣内层全图汽墨','异瓣分色',nested(8,5,'circle',.65),'均匀单色时，内层旋转的几何倾向抵消。','steam'),
  ...[36,81].map((degree,i)=>({...base('odd-'+i,'奇瓣'+['②','③'][i]+' 分色后转动 '+degree+'°','异瓣分色',nested(8,5,'circle',.65),'真实颜色分布使对应关系变化；数量与颜色配比保持不变。','steam','roles'),inkRotation:{from:8,to:13,degree}})),
]}
