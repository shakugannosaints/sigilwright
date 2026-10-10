# 玩家术语与表达规范

本规范用于当前中英文界面、引导、阵律说明和名词浮窗。术语以注册表的 `nameKey` 为名称来源，以实际计算为含义依据。玩家自定义名称、韵笔、谜语和历史更新公告保留各自表达；内部 ID 不随文案改名。

## 设计、界面与运行实例

| 中文 | English | 适用范围 |
| --- | --- | --- |
| 法阵 | Sigil | 由界环与图元组成的整体 |
| 阵图 | Design | 保存的法阵设计，可被部署或引用 |
| 阵图库 | Design library | 保存阵图的集合，区别于作品图录 |
| 生成阵 | Generator | 生成元素的法阵类型或运行节点 |
| 增幅阵 | Amplifier | 增幅上游元素流的法阵类型或运行节点 |
| 子阵 | Sub-sigil | 被当前法阵引用的生成阵图 |
| 母阵 | Parent sigil | 当前引用关系中的上层法阵 |
| 阵核／子阵核 | Core / Sub-sigil core | 基础元素结构／由子阵引用形成的阵核 |
| 图元 | Primitive | 圆、多边形、线段等基础构图单位 |
| 地脉蓝图（简称蓝图） | Ley Blueprint | 运行节点和元素流连线的工作区 |
| 阵位图 | Placement Map | 节点位置与地脉几何关系的界面 |
| 阵位 | Sigil slots | 可同时运行的法阵名额，不是地图 |
| 图录 | Portfolio | 收录作品、完成毕业课题的页面 |
| 阵律典 | Codex of Laws | 研究、阵律、手法和具名阵的页面 |
| 阵律 | Law | 识别结构并计算效果的规则 |
| 工坊 | Workshop | 资源升级界面；绘图页面使用“阵图工坊 / Sigil Studio” |

## 资源和层级

| 中文 | English | 适用范围 |
| --- | --- | --- |
| 魔力 | Mana | 凝华所得的升级资源 |
| 灵感 | Insight | 研究资源；不用“法力”“洞见”作同义名称 |
| 玄质 | Aether | 五边形阵核产出的独立元素 |
| 炎、磐、潮、岚 | Fire, Earth, Water, Wind | 四种基础元素，合称“四元” |
| 熔、汽、霆、砂 | Magma, Steam, Thunder, Sand | 熔合元素；“砂”区别于“星尘” |
| 原墨 | Raw ink | 用于染色和清洗的墨资源 |
| 炎墨等彩墨 | Fire ink, etc. | 持久颜料；砂墨为 Sand ink |
| 星尘 | Stardust | 重铸产出的资源 |
| 冕晶 | Crowns | 升阶产出的资源，不以“星冕”替称 |
| 律印 | Law seals | 归一产出的资源 |
| 界环晋阶 | Ward advancement | 开放下一阶内容，保留当前进度 |
| 重铸／升阶／归一 | Reforge / Ascend / Unify | 三层重置，区别于界环晋阶 |
| 星图 | Star Chart | 星位购买页面 |
| 星座 | Constellation | 星图的层级泛称，不再使用“星天 / Sky” |
| 第一至第五星座 | First–Fifth Constellation | 导航统一为“星座 I～V / Constellation I–V”，不用初天、次天等独立别称 |
| 星位 | Star | 可购买的星图加成节点 |
| 铭文／铭环／铭字／铭位 | Inscription / Inscription ring / Glyph / Glyph slots | 强化系统／整圈文字／单字／有效字数上限 |

## 参数与格式

- `P` 表示几何品质 / Geometric quality，`m` 表示增幅倍率，`T` 表示吞吐 / Throughput，`k` 表示共鸣系数；说明中注明符号含义，不能把倍率、品质、产出速度和资源余额互称。
- 负载是占用量，承载 / Capacity 是负载上限，承载效率是二者结算后的系数。原“绘图预算 / Drawing budget”与“图元预算 / Primitive budget”同指承载，统一使用承载。吞吐上限是吞吐 T 的解释，不设第二个词条或第二套公式。铭字权重是铭文计算参数，不称“字形负载”。
- 品质数值共用 `fmtQuality()`，小于 10 时保留三位小数，10～1000 保留一位小数，更大或极小数值遵循数值显示设置；独立数值统一写作 `P 数值`。产出速度使用 `/s`，不能套用品质精度。
- 衍生阵核 / Derived core、间隙衍生阵核 / Interstitial derived core 使用完整名称。重复研究统一称“精研 / Advanced Research”，说明中的简称不得成为另一个项目名。法阵交汇精研与地脉交汇精研分别对应两套规则；熔质精炼 / Molten Refinement 是升级，熔墨 / Magma ink 是颜料。
- 品质分析与实际生产的子阵深度、负载、传递规则应分别说明，不能用品质路径的数值说明经济路径。
- 中文说明使用全角标点，引用名称使用「」，区间使用“～”；英文说明使用英文标点。标签与数值用“：”或英文 `: `，公式采用明确的运算符和必要空格。
- 加值使用 `+`，倍率使用 `×`，门槛使用 `≥` 等符号。百分数保留 `%`，连续单位采用一致形式，例如“星尘/分钟”；短资源产速允许 `/s`，时间正文采用分钟、秒等本地化单位。
- 动态名称列表使用 `listSeparator()`：中文“、”，英文 `, `。不能在英文界面硬编码中文顿号。
- 操作提示和结算条件应准确表达。跳过奖励、工具前置和重置保留范围必须明确，不能为了肯定句格式删掉真实限制。

## 维护入口

名称和说明位于 `src/i18n/zh-CN.json`、`en-US.json`；名词浮窗位于 `src/ui/kit/glossary.ts`，名称与正文分别指定 `nameKey`、`bodyKey`；公式解释位于 `src/ui/kit/calculations.ts`。不能按相同中文反查浮窗名称，否则“阵图 / Artwork”等不同语义的同文键会互相覆盖。`localizeText` 仍用于阶段工程与历史公告；修改工程原文时须同步对应字典值。

验证命令：`pnpm exec vitest run tests/terminology.test.ts tests/i18n.test.ts tests/localization.test.ts tests/glossary.test.tsx tests/delta.test.ts --maxWorkers=2`。检查覆盖固定翻译键、跨界面名称、现行说明中的旧词、浮窗匹配和品质格式，并通过真实组件比较试炼与分享数值；不能代替逐条语义审校或浏览器排版验收。
