import { BAL } from '../../content/economy/balance'
import { R } from '../../core/registry'
import { ELEMENTS } from '../../core/sigil/types'

/** Read balance constants at display time so descriptions follow economy tuning. */
export function calculationText(id: string): string | undefined {
  switch (id) {
    case 'stardust': case 'reforge':
      return `星尘 = ⌊√(M ÷ ${BAL.reforge.div}) × 星尘收益倍率⌋。M 为本次重铸周期累计产生的魔力，已花费部分也计入；首次重铸门槛 ${BAL.reforge.firstThreshold}，之后为 ${BAL.reforge.threshold}。全部倍率相乘后向下取整。`
    case 'crown': case 'ascend':
      return `冕晶 = ⌊(M ÷ ${BAL.ch2.ascend.threshold})^${BAL.ch2.ascend.pow} × 冕晶收益倍率 × 曲线加成⌋。M 为本次重铸周期累计魔力，已花费部分也计入。达到 ${BAL.ch2.ascend.threshold} 魔力，并满足升阶入口条件后可以领取。曲线加成 = 1 + 曲线奖励系数 × Q ÷ (Q + 曲线基准)，Q 是有效曲线阵的固定基准最高品质；第四章前加成为 1。全部倍率相乘后只向下取整一次。`
    case 'seal': case 'unity':
      return `律印 = ⌊(C ÷ ${BAL.ch4.unity.crown})^${BAL.ch4.unity.pow} × 律印收益倍率 × 地脉加成⌋。C 为上次归一后累计获得的冕晶，已花费部分也计入。地脉加成 = 1 + log₂(max(1, 地脉平均倍率)) × 地脉律印系数。全部倍率相乘后只向下取整一次；领取还需满足归一的构图与进度条件。`
    case 'generator': case 'resonance': case 'k':
      return '普通元素每秒产出 = 对应几何产出 × 共鸣增益 × 总产出倍率 × 对应元素倍率 × 地脉倍率。共鸣增益 = 1 + max(0, k − 1) × log₂(1 + 四元几何产出 ÷ 10)。四元几何产出取铭文强化前的炎、磐、潮、岚总和；熔合元素也享受此增益。玄质每秒产出 = 玄质几何产出 × 玄质倍率 × 地脉倍率。'
    case 'amplifier': case 'capacity':
      return `实际吞吐 T = 几何吞吐 × 总产出倍率 × 吞吐倍率。常规模式先计算 G = 1 + (m − 1) × min(1, T ÷ F)，F 为可增幅输入总量。随流模式按每个元素通道的输入 f 计算 G = 1 + (m − 1) × min(1, T ÷ f + 随流系数)。然后按该流量已增幅的次数 n 计算权重 w = 串联效率^max(0, n + 1 − D)，实际输出 = 输入 × G^w。新档完整深度 D 为 ${BAL.v9.amplifier.fullDepth}，效率初始为 ${BAL.v9.amplifier.efficiency * 100}%，永久调谐逐档提高。混合来源保留各自层级，共用本节点的基础承载计算；达到已学串联上限的部分原样通过。旧档已学深度保留完整效力，可在蓝图节点查看。`
    case 'condenser': case 'mana':
      return `魔力每秒产出 = Σ(各元素输入 × 对应凝华系数) × 凝华倍率。当前系数：${ELEMENTS.map(e => `${R.resources.get(e)?.glyph ?? e} ${R.resources.get(e)?.condense ?? 1}`).join('、')}。玄质经过凝华器时同时存入资源栏。`
    case 'altar': case 'insight':
      return `灵感每秒产出 = 元素输入总量 × ${BAL.altar.ratio} × (1 + ${BAL.altar.perKind} × max(0, 有效元素种类 − 1)) × 灵感倍率。每秒输入大于 10⁻⁹ 的元素计为一种，玄质也参与种类与输入量计算。`
    case 'sub': case 'embedEfficiency':
      return `子阵核产出 = 原图各元素产出 × r² × 嵌入效率 × 压缩品质 ÷ 原图总品质。r 是引用半径。原图品质 P ≤ ${BAL.ch3.subReference} 时，压缩品质 = P；超过时 = ${BAL.ch3.subReference} × (1 + ln(P ÷ ${BAL.ch3.subReference}))。外层阵律与承载效率随后结算。`
    case 'efficiency': case 'budget':
      return '承载效率 η = min(1, (承载 ÷ 负荷)²)。负荷为 0 时取 1；阵核几何产出与增幅阵的增益部分 (m − 1) 按该效率结算。几何吞吐由吞吐阵律单独决定。'
    case 'trial':
      return '试炼奖励倍率 = min(3, 1 + 奖励系数 × log₂(1 + 最高品质 ÷ 参考品质))。最高品质、参考品质与奖励系数显示在各试炼条目中，采用试炼固定解析条件；单项倍率上限为 3。'
    case 'routing':
      return '输入端口可接入多条线路，同类元素流量相加。分流器第 i 个出口 = 汇总输入 × 权重ᵢ ÷ 权重总和，各元素使用相同比例；全部权重为 0 时没有输出。出口可配置 2–3 个，扩展研究后最多 6 个。整流器合流模式输出全部汇总元素；按元素模式将每种元素的汇总量送至对应出口，出口随元素解锁。两者保持元素种类，不占阵位；未连接的输出进入元素储备。'
    case 'inscription': case 'inscap':
      return '单字系倍率 = min(单系上限, (1 + a × 有效字数^p) × 铭文语法倍率)。有效字数按阵律给予的字权重求和；仅计入铭位上限内的铭字，且该字系必须有实际作用对象。衡系的承载倍率 = 1 + 承载转换系数 × (单字系倍率 − 1)。a、p、单系上限与语法倍率按当前铭文研究和阵律结算。'
    case 'pricing': case 'research':
      return '第 L 级费用 = ⌊基础费用 × 10^[aL + bL(L − 1)/2 + Σ(斜率增量 × max(0, L − 分段等级))]⌋。L 从 0 开始；a、b 和各分段参数由项目费用曲线决定。批量购买累加实际每级账单；“最大”选择资源可支付且不超过等级上限的最多等级。'
    default: return undefined
  }
}

export const CALCULATION_TERMS = ['stardust', 'crown', 'seal', 'generator', 'amplifier', 'condenser', 'altar', 'sub', 'efficiency', 'trial', 'routing', 'inscription', 'pricing'] as const
