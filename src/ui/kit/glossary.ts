import { getLocale, localizeText, t } from '../../i18n'
import { INK_IDS } from '../../core/ink/types'
/** Player-facing definitions. Keep these concrete; numbers and current bonuses belong in the live panels. */
export interface GlossaryEntry { id: string; name: string; aliases: readonly string[]; body: string }
const entry = (id: string, name: string, body: string, ...aliases: string[]): GlossaryEntry => ({ id, get name() { return localizeText(name) }, get body() { return localizeText(body) }, get aliases() { return [...new Set([name, ...aliases].map(localizeText))] } })
export const GLOSSARY: readonly GlossaryEntry[] = [
  ...['instant', 'floor', 'burst', 'cut'].map(id => ({
    id: `curio.${id}`,
    get name() { return t(`glossary.curio.${id}.name`) },
    get aliases() { return [t(`glossary.curio.${id}.name`)] },
    get body() { return t(`glossary.curio.${id}.body`) },
  })),
  ...['raw', ...INK_IDS].map(id => ({
    id: `ink.${id}`,
    get name() { return t(`res.ink.${id}`) },
    get aliases() { return [t(`res.ink.${id}`)] },
    get body() { return t(`res.ink.${id}.desc`) },
  })),
  entry('sigil', '法阵', '由界环和图元组成的图形。阵律识别其中的结构，计算元素产出或增幅倍率。'),
  entry('design', '阵图', '保存的法阵设计。可以在蓝图中装入生成阵或增幅阵；生成阵图也可以引用为子阵。'),
  entry('blueprint', '蓝图', '安排运行节点和连线的工作区。连线把上游节点的元素送到下游节点。'),
  entry('workshop', '工坊', '购买资源升级、提升元素产出和共鸣系数的界面。'),
  entry('generator', '生成阵', '使用阵图持续生成元素的运行节点。产量由几何结构、共鸣和工坊加成共同决定。'),
  entry('amplifier', '增幅阵', '接收上游元素并提高其流量的运行节点。阵图决定增幅倍率，输入量受到吞吐上限约束。'),
  entry('capacity', '吞吐上限', '增幅阵每秒可以处理的元素输入量。超过上限的输入按照节点的吞吐规则结算。'),
  entry('slot', '阵位', '蓝图中可同时运行的生成阵和增幅阵名额。'),
  entry('node', '节点', '蓝图中的运行单位，例如生成阵、增幅阵、凝华器和灵感石台。'),
  entry('condenser', '凝华器', '将蓝图中流入的元素按各自倍率换算为魔力的节点。流入的玄质同时存入资源栏。'),
  entry('altar', '灵感石台', '从蓝图流入的元素中提炼灵感的节点。输入的元素种类影响提炼效率。'),
  entry('furnace', '熔合炉', '将配方指定的两种基础元素按一比一转化为熔合元素的节点。可以切换当前配方。'),
  entry('flow', '元素流', '蓝图连线每秒传送的元素数量。'),
  entry('routing', '元素路由', '输入可汇入多条线路。分流器按权重分配到多个目标；整流器汇总来源，并选择合流或按元素分类输出。', '分流器', '整流器'),
  entry('ward', '界环', '法阵的外侧边界。界环等级决定当前可用的图元与阵律层级。'),
  entry('primitive', '图元', '组成法阵的基本图形，例如圆、正多边形、线段和射线。'),
  entry('core', '阵核', '法阵中产生基础元素的结构。多边形或规则辐条等图元结构通过阵律形成阵核。'),
  entry('derived', '衍生核', '由图形边围成的合格区域形成的阵核。间隙阵律识别这些区域并赋予元素产出。', '衍生阵核'),
  entry('subcore', '子阵核', '引用子阵后形成的阵核。其元素组成来自所引用的生成阵图。'),
  entry('sub', '子阵', '嵌入当前法阵的另一张生成阵图。实际产出按已开放的传递规则、半径平方与嵌入效率逐层结算；生产引用负载为外环负载＋半径²×子阵已结算负载，母阵锚定可减轻整份引用负载。品质 P 使用独立的几何评分与负载口径。', '子法阵'),
  entry('rule', '阵律', '识别几何结构并计算产出或倍率的规则。满足对应条件的阵核获得该规则的效果。'),
  entry('method', '手法', '通过手工构图学会的快捷绘图工具。例如绘出旋转排列后，可以使用旋转复制工具。'),
  entry('catalog', '图录', '收藏生成阵作品的页面。前七格对应毕业课题，收录作品可以提高产出和律印收益。'),
  entry('trial', '试炼', '使用固定解析条件的构图挑战。最高品质纪录转化为条目所列的长期加成。'),
  entry('named', '具名阵', '具有特定构图要求的法阵。完成对应结构后获得该条目列出的发现奖励。'),
  entry('curio', '拾遗', '通过特定构图发现的小型条目。奖励可以提升升级等级、重置起始等级或资源。'),
  entry('quality', '几何品质', '法阵本身的构图评分，记作 P。生成阵以几何产出计算，增幅阵以倍率和吞吐计算。', '几何品质 P', '法阵品质 P', '品质 P', '阵效 P', 'P'),
  entry('resonance', '共鸣', '把生成阵的基础四元几何产出换算为魔力强度的机制。几何产出越高，共鸣系数带来的提升越大。'),
  entry('k', '共鸣系数', '控制共鸣增益强度的参数 k。可以通过工坊升级和星位提高。', '共鸣系数 k'),
  entry('basefour', '四元', '炎、磐、潮、岚四种基础元素。它们由对应阵核产生，可以用于研究和升级。', '基础四元'),
  entry('fire', '炎', '正三角形和等腰三角形等阵核产生的基础元素。用于升级、研究，并可经凝华器换算为魔力。'),
  entry('earth', '磐', '正方形阵核产生的基础元素。用于升级和制图研究，并可经凝华器换算为魔力。'),
  entry('water', '潮', '正六边形阵核产生的基础元素。用于升级、研究，并可经凝华器换算为魔力。'),
  entry('wind', '岚', '辐条阵核产生的基础元素。用于升级、研究，并可经凝华器换算为魔力。'),
  entry('magma', '熔', '炎与磐组合形成的熔合元素。通过交融或对应熔合炉配方获得，用于提高元素产出。'),
  entry('steam', '汽', '炎与潮组合形成的熔合元素。通过交融或对应熔合炉配方获得，用于提高凝华效率。'),
  entry('thunder', '霆', '岚与潮组合形成的熔合元素。通过交融或对应熔合炉配方获得，用于提高灵感产出。'),
  entry('dust', '砂', '磐与岚组合形成的熔合元素。通过交融或对应熔合炉配方获得，用于提高增幅吞吐。'),
  entry('fusion', '熔合元素', '炎、磐、潮、岚按指定配方组合形成的元素。可由交融阵律中的阵核结构生成，或由熔合炉转化对应的两种基础元素。', '融合元素', '二级元素'),
  entry('mana', '魔力', '运行蓝图获得的资源，用于购买工坊升级。本次重铸前累计产生的魔力决定重铸星尘收益。'),
  entry('insight', '灵感', '运行法阵获得的研究资源。用于研究图元、体系、制图能力和阵律精研。'),
  entry('aether', '玄质', '五边形阵核产生的元素。用于高阶研究、升级和星位，按自己的产出通道结算。'),
  entry('stardust', '星尘', '重铸获得的资源。用于购买星位和星炉升级，重铸时保留，升阶和归一后重新积累。'),
  entry('crown', '冕晶', '升阶获得的资源。用于冕星和后续星天，归一后重新积累。'),
  entry('seal', '律印', '归一获得的资源。用于改写规则及后期星位。'),
  entry('reforge', '重铸', '按本次累计魔力结算星尘并开始新的积累阶段。重建常规工坊升级，保留阵图、研究和已掌握阵律。'),
  entry('ascend', '升阶', '获得冕晶并重建重铸层进度的操作。保留阵图、基础研究、阵律发现和冕星。首次升阶后第一星座永久保留；首次归一后前三星座永久保留，此前次恒可在升阶时保留第二星座。'),
  entry('unity', '归一', '获得律印并重建升阶层进度的操作。保留阵图、基础研究、阵律发现和改写。'),
  entry('star', '星位', '星图中可购买的加成节点。各星天消耗星尘、元素或冕晶等资源。'),
  entry('chart', '星图', '购买星位的页面。可切换星天、查看加成，并执行重铸、升阶或归一。'),
  entry('sky', '星天', '星图的一个层级。每一层有独立的星位和购买条件。'),
  entry('rewrite', '改写', '消耗律印获得的规则调整。可以改变阵律条件、倍率计算或重置后的保留内容。'),
  entry('research', '精研', '多次研究同一项目以提高阵律参数的机制。参数变化显示在研究详情中。'),
  entry('precision', '精度下限', '图元参与法阵计算所需的最小尺寸，相对于界环尺度计算。降低此值可以使用更小的图元。'),
  entry('budget', '承载', '当前法阵可承担的负载上限。负载超过承载时，产出和增幅效果按承载效率结算。'),
  entry('load', '负载', '实际生产中，图元、交点与子阵引用占用的承载。子阵引用负载为外环负载加半径平方乘子阵已结算负载，锚定可减轻整份引用负载。'),
  entry('efficiency', '承载效率', '负载与承载共同决定的效率。负载在承载范围内时为 100%；超出时按（承载 ÷ 负载）的平方计算。'),
  entry('symmetry', '对称阶', '图形旋转一周时重复重合的次数。例如六重旋转对称的对称阶为 6。'),
  entry('junction', '交点', '参与阵律计算的线或边相交的位置。相应上限和阵律决定可获得的效果。'),
  entry('inscription', '铭文', '配置在法阵中的附加强化。按铭文条目提高实际产出或增幅效果。'),
  entry('insring', '铭环', '界环外的一整圈铭文。按照字系、单系上限和铭文阵律计算整体效果。'),
  entry('insletter', '铭字', '铭文中的一个有效字符，归属于某个字系，并承担起、承或合中的一个位置。'),
  entry('insslot', '铭位', '一张法阵可以计入效果的铭字数量上限。按铭文顺序使用前面的字符。'),
  entry('inssystem', '字系', '铭字的效果类别。炎、潮、磐、岚、熔、玄对应元素产出，增系作用于增幅倍率，衡系提高承载。'),
  entry('inscap', '单系上限', '一个铭文字系可以达到的倍率上限。增加同系铭字会逐渐接近这一上限。'),
  entry('embedEfficiency', '嵌入效率', '子阵产出传入母阵时使用的系数。相关研究与玄质升级可以提高该系数；生产引用负载同时计入外环负载与按面积传入的子阵已结算负载。'),
  entry('embedDepth', '嵌套深度', '子阵中继续引用子阵时，可参与计算的引用层数上限。实际生产使用已开放的经济展开深度；品质 P 与试炼使用各自解析条件中的深度。'),
  entry('geometry', '几何产出', '由有效图元、阵核、阵律和承载效率得到的元素量，用于计算品质 P。实际生产按生产负载、子阵传递、重叠减益和铭文效果另行结算，共鸣使用生产结算中的四元基数。'),
  entry('structure', '结构阵律', '作用于具体阵核的几何关系，例如外接、内切、双鱼和同心回响。'),
  entry('global', '全阵律', '作用于法阵整体的规则，例如旋转对称、镜像对称、引线和协律。'),
  entry('forge', '星炉', '消耗星尘购买的升级分组。星炉等级在重铸时保留；首次归一前升阶会重建星炉，首次归一后升阶保留已有投资；归一时重新积累。'),
  entry('ink', '墨质精炼', '消耗魔力购买的工坊升级，提高生成阵的四元及熔合元素产出。'),
  entry('familiar', '使魔', '获得对应解锁后执行自动化操作的伙伴。墨灵和环灵购买升级，钟灵按收益速率执行重铸。'),
  entry('finekeep', '恒精', '让精度下限保持在曾经达到的最低纪录的改写。跨升阶与归一使用这一纪录。'),
  entry('rose', '玫瑰线', '由多片花瓣组成的曲线图元。花瓣数和尺寸决定形状，可以用于花室构图。'),
  entry('cycloid', '内摆线', '圆在另一个圆内滚动时描出的带尖点曲线。尖点落在阵核顶点上时可以形成尖锁。'),
  entry('spiral', '黄金螺线', '按黄金比逐步缩放的螺旋曲线。用于定位黄金生长中的阵核排列。'),
  entry('isotri', '等腰三角', '两条边等长的三角形图元。形成炎锋阵核，并可参与同轴和三线共点等结构。', '等腰三角形'),
  entry('ley', '地脉', '阵位图中由节点位置形成的几何连线。激活地脉阵律后，为线上节点提供位置加成。'),
  entry('leychart', '阵位图', '查看和调整蓝图节点空间位置的界面。节点排列用于识别地脉结构。'),
  entry('offline', '离线收益', '普通存档再次打开时，按离开时的蓝图产率和可结算时长补发的资源。'),
  entry('speedrun', '速通存档', '在创建时标记的存档。按网页前台运行时间计时和结算收益，并记录已完成的有效操作。'),
  entry('circum', '外接', '多边形顶点落在同一圆上的几何关系。外接阵律为符合条件的阵核提供倍率。'),
  entry('incircle', '内切', '圆与多边形各边相切的几何关系。内切阵律为符合条件的阵核提供倍率。'),
  entry('trangle', '三角阵核', '由正三角形形成的阵核，产生炎。'),
  entry('square', '方阵核', '由正方形形成的阵核，产生磐。'),
  entry('hex', '六边阵核', '由正六边形形成的阵核，产生潮。'),
  entry('pent', '五之核', '由正五边形形成的阵核，产生玄质。'),
  entry('itri', '炎锋', '由等腰三角形形成的炎阵核。可以参与同轴、三线共点等阵律。'),
  entry('embedded', '嵌套', '将另一张生成阵图作为子阵嵌入当前法阵的机制。各层分别结算负载和产出，再按引用的半径平方传入上层。'),
  entry('lead', '引线', '起点位于界环之内的射线。引线阵律提高生成阵产出或增幅阵吞吐。'),
  entry('echo', '同心回响', '同心且大于阵核外接圆的圆提供的增益。后续圆的贡献按递减系数计算，再累加到对应阵核。', '回响'),
  entry('spoke', '辐条阵核', '至少三条线段共用一个端点并等角展开形成的阵核。产生岚，基础产量随辐条数增加。'),
  entry('interstice', '间隙', '识别图形边交叉围出的正三角形、正方形或正六边形，并生成衍生核的阵律。'),
  entry('harmony', '和声', '同心阵核的半径满足特定比例时获得的增益。每个合格伙伴为对应阵核增加倍率。'),
  entry('confluence', '交融', '在一对双鱼圆两侧放置可熔合元素的阵核，额外产生熔合元素的阵律。产量取决于两侧阵核产出的几何平均。'),
  entry('chamber', '独室', '阵核单独位于一个圆内时获得的结构加成。'),
  entry('nest', '同调', '子阵与当前法阵外框具有相同旋转对称阶，并居中或完整旋转排列时获得的结构加成。'),
  entry('pentad', '五芒', '五边形与同顶点五角星组成的结构。相应阵律提高玄质阵核产出。'),
  entry('stream', '流线', '首尾相接的圆弧围成闭合回路时，为内部阵核提供加成的阵律。接缝平滑程度影响额外增益。'),
  entry('concord', '协律', '同一法阵中生效的结构阵律达到规定种类数时，提高全阵产出的阵律。'),
  entry('vesica', '双鱼', '两个等大的圆各自经过对方圆心形成的结构。阵核全部顶点位于两圆交叠区域时获得加成。'),
  entry('chain', '链环', '同一个圆同时外接一个阵核、内切另一个阵核时，为两者提供加成的阵律。'),
  entry('starglow', '星辉', '阵核全部顶点位于星形内环中时，按星形角数获得的结构加成。'),
  entry('rotation', '旋转对称', '法阵按一定角度旋转后与原图重合的性质。对应阵律按对称阶提高本层普通阵核的效果。'),
  entry('mirror', '镜像对称', '法阵沿某条轴线翻转后与原图重合的性质。对应阵律提高本层普通阵核的效果。'),
  entry('cross', '交汇', '至少三个图形交于同一点的结构。法阵阵律按交汇点加成；地脉阵律按节点处激活地脉数加成。'),
  entry('anchor', '锚定', '图形的全部关键点落在其他有效图形上时减轻负载。子阵按引用圆心判定锚定，母阵的支承来自本层有效图形；实际生产减轻整份引用负载，品质 P 与试炼评分减轻外环负载。'),
  entry('settle', '负载结算', '比较法阵负载与承载，按承载效率计算最终效果的步骤。'),
  entry('word', '成词', '同一铭文字系按起、承、合顺序组成至少三字词语时，提高词内铭字计数的阵律。'),
  entry('period', '同律', '铭文短句的整圈重复次数等于阵图旋转对称阶时，提高铭环倍率的阵律。'),
  entry('palindrome', '回文', '镜像对称阵图上的铭文正读与反读相同时，提高铭环倍率的阵律。'),
  entry('close', '闭环', '整段铭文以同一字系的起开头、合结尾，并达到字数要求时，提高铭环倍率的阵律。'),
  entry('petal', '花室', '阵核独居于玫瑰线花瓣中时获得的加成。每片花瓣都有阵核时，还获得整花增益。'),
  entry('width', '定宽', '围绕奇数边正多边形顶点绘弧形成的结构。符合条件时为对应阵核提供加成。'),
  entry('lock', '尖锁', '内摆线尖点落在多边形阵核顶点上时，按锁住顶点数获得的结构加成。'),
  entry('growth', '黄金生长', '同边数阵核沿黄金螺线排列并按黄金比缩小时，为链上阵核提供的加成。'),
  entry('coaxis', '同轴', '朝向相反的等腰三角形共用轴线时，按成对数量为轴上三角形提供的加成。'),
  entry('concur', '三线共点', '至少三个等腰三角形的边交于同一点时，按各三角形参与共点的数量获得的加成。'),
  entry('bindu', '明点', '子阵位于至少五个等腰三角形内部时，按全图共点数获得的加成。'),
  entry('ratio', '黄金比', '数值约为 1.618 的比例，记作 φ。和声、黄金生长及地脉间距等结构使用这一比例。'),
  entry('throughput', '吞吐', '增幅阵每秒可以增幅的输入总量，记作 T。超出部分按原流量送出。', '吞吐量', 'T'),
  entry('multiplier', '增幅倍率', '增幅阵对吞吐范围内元素流应用的倍数，记作 m。', 'm'),
]

export interface GlossaryPart { text: string; entry?: GlossaryEntry }
let aliasLocale = getLocale()
const buildAliases = () => GLOSSARY.flatMap(e => e.aliases.map(text => ({ text, lower: text.toLowerCase(), word: /^[A-Za-z](?:.*[A-Za-z])?$/.test(text), entry: e }))).sort((a, b) => b.text.length - a.text.length)
let aliases = buildAliases()
// Sidebar prose is rendered on the resource ticker. Reuse matches; cap dynamic-value strings in memory.
const cache = new Map<string, GlossaryPart[]>()
/** Left-to-right, longest match. Caller excludes definition titles to keep self references plain. */
export function glossaryParts(text: string, excluded: readonly string[] = []): GlossaryPart[] {
  const locale = getLocale()
  if (locale !== aliasLocale) {
    aliasLocale = locale
    aliases = buildAliases()
    cache.clear()
  }
  const key = JSON.stringify([locale, text, excluded])
  const cached = cache.get(key)
  if (cached) return cached
  const parts: GlossaryPart[] = []
  const lower = text.toLowerCase()
  let plain = '', i = 0
  while (i < text.length) {
    const match = aliases.find(a => {
      if (excluded.includes(a.entry.id) || !lower.startsWith(a.lower, i)) return false
      const next = text[i + a.text.length] ?? ''
      if (a.word) return !/[A-Za-z0-9_]/.test(text[i - 1] ?? '') && !/[A-Za-z0-9_]/.test(next)
      // Single-character resource names stay plain inside ordinary words such as 熔合、潮流、砂金.
      return a.text.length !== 1 || !/\p{Script=Han}/u.test(next) || /[与和的或]/.test(next)
    })
    if (match) {
      if (plain) { parts.push({ text: plain }); plain = '' }
      parts.push({ text: text.slice(i, i + match.text.length), entry: match.entry }); i += match.text.length
    } else { plain += text[i++]; }
  }
  if (plain) parts.push({ text: plain })
  if (cache.size >= 512) cache.delete(cache.keys().next().value!)
  cache.set(key, parts)
  return parts
}
