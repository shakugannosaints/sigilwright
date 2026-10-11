import {circle,leafRing,crescentRing,ribbonRing,type CurvedCase,type CurveSpec} from './processing-curved'
const orbit=(n:number,d:number,r:number,phase=0)=>Array.from({length:n},(_,i)=>circle(r,d*Math.cos(phase+Math.PI*2*i/n),d*Math.sin(phase+Math.PI*2*i/n)))
const inner=(scale=1,phase=0)=>leafRing(6,.075*scale,.126*scale,.056*scale,Math.PI/4,phase)
const outer=()=>orbit(6,.57,.38)
const lotus=()=>leafRing(8,.52,.95,.32,Math.PI/4)
const base=(id:string,name:string,route:string,shapes:CurveSpec[],note:string,stage=6,budget=400,recipe:CurvedCase['recipe']='fire',paint:CurvedCase['paint']='flat'):CurvedCase=>({id,name,route,shapes,note,stage,budget,recipe,paint})
export function curvedCases():CurvedCase[]{return [
  base('leaf-thin','弧叶① 交织狭窄','弧叶', [...leafRing(8,.52,.75,.16,Math.PI/4),circle(.98)],'瓣数相同；细长轮廓并不自动获得强环列收益。',4,300),
  base('leaf-wider','弧叶② 增加鼓度','弧叶',[...leafRing(8,.52,.75,.24,Math.PI/4),circle(.98)],'扩大共有域，改善交角，同时保留中央孔域。',4,300),
  base('leaf-balanced','弧叶③ 完整轮转','弧叶',[...leafRing(8,.52,.75,.32,Math.PI/4),circle(.98)],'形成带旋向的八瓣结构；所有相邻连接都参与限制。',4,300),
  base('leaf-extended','弧叶④ 调整长宽比','弧叶',[...lotus(),circle(.98)],'同墨量下重新组织工作面积；不是新增专属图元倍率。',4,300),
  base('leaf-tangential','弧叶⑤ 转为切向','弧叶',[...leafRing(8,.52,.95,.32,Math.PI/2),circle(.98)],'同尺寸转动各瓣，交织位置与交角改变；存在更弱的布局。',4,300),
  base('ribbon-concentric','弧带① 同心扇段重叠','弧带',[...ribbonRing(8,.70,.28,Math.PI*2/8*1.4),circle(.98)],'包含长段近重合边界；保留此稿作为不理想的对照。'),
  base('ribbon-thin','弧带② 分开曲率中心','弧带',[...crescentRing(6,.72,.16,Math.PI*2/6*1.3,-.12),circle(.98)],'真实交织取代近重合；带宽仍较窄。'),
  base('ribbon-balanced','弧带③ 调整带宽','弧带',[...crescentRing(6,.72,.32,Math.PI*2/6*1.3,-.12),circle(.98)],'形成六道相接的新月带；目前仍未赶上圆列与弧叶。'),
  base('ribbon-wide','弧带④ 扩大交织','弧带',[...crescentRing(6,.72,.32,Math.PI*2/6*1.7,-.12),circle(.98)],'速度增加但节墨稍降，不能按增加图元数解释。'),
  base('composite-start','复合① 保留中央孔域','复合弧叶',[...outer(),circle(.98)],'外层圆列作为共同对照。',5),
  base('composite-overfull','复合② 内叶占孔过满','复合弧叶',[...outer(),...inner(1.5,Math.PI/6),circle(.98)],'检查空间余量，不因新增六个内叶就保证收益。',5),
  base('composite-small','复合③ 内叶过小','复合弧叶',[...outer(),...inner(.42,Math.PI/6),circle(.98)],'空间充裕，但工作面积不足。',5),
  base('composite-balanced','复合④ 调整内叶尺度','复合弧叶',[...outer(),...inner(1,Math.PI/6),circle(.98)],'圆列与弧叶服从相同的孔域容纳、面积与尺度规则。',5),
  base('phase-leaf-0','界映① 内叶对位','弧叶界映',[...outer(),...inner(1,0),circle(.98)],'同一几何预算，对位偏向加工速度。'),
  base('phase-leaf-15','界映② 内叶转动 15°','弧叶界映',[...outer(),...inner(1,Math.PI/12),circle(.98)],'有限旋转对应可用于闭合弧链，仍不是完整共形映射。'),
  base('phase-leaf-30','界映③ 内叶交错','弧叶界映',[...outer(),...inner(1,Math.PI/6),circle(.98)],'交错偏向原料利用率；内叶形状仍影响局部交织。'),
  base('boundary-wrong','标弧① 平均色相同·条带错位','边界对应',[...outer(),...orbit(6,.075,.063),circle(.98)],'两层各一半炎墨、一半潮墨，内层染色位置错开。',6,400,'fire','boundary-flipped'),
  base('boundary-aligned','标弧② 修正条带位置','边界对应',[...outer(),...orbit(6,.075,.063),circle(.98)],'几何、总墨量与每种颜色的数量相同，只调整内层边界上的染色位置。',6,400,'fire','boundary'),
  base('color-flat','调和① 全图汽墨','弧叶调和',[...lotus(),circle(.98)],'同几何、同总墨量的全图成品色基准。',6,400,'steam','flat'),
  base('color-roles','调和② 分开外露弧与共有弧','弧叶调和',[...lotus(),circle(.98)],'炎墨和潮墨沿外露弧交替，汽墨用于实际共有弧。',6,400,'steam','roles'),
  base('color-wrong','调和③ 将颜色角色放反','弧叶调和',[...lotus(),circle(.98)],'与分色稿比较：共有弧原色、外露弧成品色。',6,400,'steam','inverted'),
  base('family-circle','家族·八圆吞吐','成熟家族',[...orbit(8,.5284090909090909,.4015909090909091),circle(.96)],'上一轮圆构图的成熟吞吐对照。'),
  base('family-leaf','家族·八叶旋纹','成熟家族',[...lotus(),circle(.98)],'不同轮廓的可竞争方案；同研究、400 点墨。'),
  base('family-double','家族·双层圆列','成熟家族',[...outer(),...orbit(6,.075,.063,Math.PI/6),circle(.98)],'原料紧缺时的圆构图对照。'),
  base('family-mixed','家族·圆列内叶','成熟家族',[...outer(),...inner(1,Math.PI/6),circle(.98)],'复合域不要求各层使用同一种轮廓。'),
  base('control-open','对照·未闭合的单侧弧','反例',lotus().filter((_,i)=>i%2===0),'外观仍像花纹，但不存在可结算的完整闭合域。'),
  base('control-plain','对照·双同心环','反例',[circle(.85),circle(.45)],'包络与环域本身不能替代加工阵所需的交织。'),
  base('control-crowded','对照·拥挤共有中心','反例',[...leafRing(8,.24,.95,.42,Math.PI/4),circle(.98)],'大量交点与密集覆盖不能替代有用的孔域与局部形状。'),
]}
