# 实现计划（MVP）

本计划说明 MVP 如何实现、各模块如何衔接。产品范围以 [设计方案 v0.2](design/Sigilwright_Design_Plan.md) 第 14 节为准，决策见 [DECISIONS.md](DECISIONS.md)，进度见 [PROGRESS.md](PROGRESS.md)。

## 1. 技术栈

| 层 | 选择 |
|---|---|
| 语言 / 构建 | TypeScript strict · Vite（平台 Three.js 游戏项目，静态产物 `dist/`） |
| 界面 | React 19 + SVG；全局 UI 状态用 Zustand |
| 蓝图 | @xyflow/react，自定义节点、连线与交互映射 |
| 光效层 | Three.js：全屏背景着色器 + 重铸演出 |
| 大数 | break_eternity.js（资源、成本、累计量） |
| 存档 | localStorage；导出串与分享码使用 fflate + Base64 |
| 音频 | WebAudio 合成音效与几何发声；两首 AI 生成背景音乐（流式加载） |
| 测试 | Vitest：几何、关系、阵律金标准、流量求解、经济、存档迁移；无头模拟器校准节奏 |

## 2. 目录结构与职责

```text
src/
  core/                    纯逻辑，零 DOM 依赖，可在 Node 中运行（模拟器与测试直接调用）
    registry/              defineXxx() 与注册表；启动时校验 ID 引用完整性
    math/                  向量、角度、容差、安全表达式求值、数字格式化
    geometry/              曲线表示、解析求交（线/圆）、点在多边形内、聚类
    sigil/                 文档模型、构造绑定求解、特征图、对称检测、阵律引擎、编译、具名阵识别
    graph/                 蓝图 DAG、校验、稳态流量求解
    economy/               状态、Tick、升级、研究、重铸、星图、使魔、离线
    stats/                 通用 Stat / Modifier 管线（加 / 乘 / 幂，可展开明细）
    save/                  序列化、版本迁移、导入导出、单个设计分享码
    events/                类型化事件总线
    game.ts                Game 门面：持有状态、执行动作、派发事件
  content/                 全部游戏内容：数据 + 小函数，按 ID 注册
    primitives/            circle · segment · ray · triangle · square · hexagon · star
    constructs/            circumcircle · incircle · ring · rotate · mirror · orbit（绑定构造）
    rules/                 15 条阵律
    named/                 生命之种 · 六芒双环
    nodes/                 sigil · condenser · altar · splitter
    resources.ts upgrades.ts research.ts stars.ts familiars.ts prestige.ts commands.ts
    index.ts               注册全部内容
  app/                     主循环、Zustand 界面状态、撤销重做、音频与存档接线
  ui/
    ds/                    设计令牌、基础组件（按钮、提示框、面板、芯片、图标、数字）
    shell/                 应用外壳：导航栏、资源栏、重铸入口、低语通知
    sigil/                 SigilView：法阵 SVG 渲染（工坊、节点缩略图、标题、图谱共用）+ 阵文铭环
    title/ blueprint/ studio/ codex/ starmap/ archive/
    fx/                    Three.js 背景与重铸演出
  audio/                   合成音效、几何发声、背景音乐
  i18n/zh-CN.json          全部界面文案
tools/simulator/           无头节奏模拟与参考设计
tests/                     Vitest 单元测试与金标准法阵
docs/                      设计方案、决策、进度、平衡记录
```

依赖方向：`content → core/registry`，`app → core + content`，`ui → app`。`core/` 不引用 `content/`、`app/` 与 `ui/`。

## 3. 关键数据流

1. **工坊**：玩家操作 → 指令（可撤销）→ `SigilDoc` → 构造绑定求解 → 图形实例 → 几何特征（顶点、交点、关系）→ 阵律引擎（阵核 → 结构 → 全局 → 负荷）→ `SigilAnalysis`（产出、倍率、负荷、明细、未知共鸣、具名阵）→ 解析面板与画布高亮。
2. **保存为节点**：`SigilAnalysis` 编译为 `SigilSpec`（类型、端口、产出向量或 m/T），写入阵图库的设计版本；蓝图中该设计的全部实例同步。
3. **蓝图**：节点 + 连线 → 拓扑排序 → 稳态流量（元素向量）→ 各资源每秒速率；未连接输出计入仓储。
4. **经济 Tick（20 Hz）**：`资源 += 速率 × dt`；使魔自动购买；累计量驱动解锁与重铸预览。离线收益按 10 秒分段模拟。
5. **Stat 管线**：阵律与升级都产出 Modifier，任何数字都可展开来源明细。

### 对称判定与嵌套契约

`core/sigil/symmetry-geometry.ts` 负责活动图形的递归旋转 / 镜像匹配；`symmetry-policy.ts` 规定整体、外框和静态内容身份各自的范围。几何事实与奖励分开，不能用父阵的整体阶数倒推同调资格：

| 入口 | 当前行为与用途 |
|---|---|
| `globalRotationOrder` / `globalMirrorAxis` | 检查全部活动图形，递归考虑子阵本体、朝向、位置与镜像手性。`SigilAnalysis.symmetry` / `Features.geometry` 保存实际几何事实，独立于阵律掌握状态和 `symCap`；连续旋转对称记作 `Infinity`。旋转奖励使用 `min(真实阶数, symCap)`，镜像按本体真实轴判定。 |
| `nestFrameRotationOrder` | 外框仅含本层普通活动图形，排除所有子阵引用；复用整体解析已有的图形几何，仅求旋转阶。`st.nest` 另要求本层存在普通阵核、子阵真实阶数与外框相等且至少为 2。居中引用直接满足位置要求；偏心引用须组成同阶完整旋转轨道，且每个成员均满足阶数要求。完整轨道可独立获得同调，每个子阵核只结算一次；额外异阶或错位子阵可以破坏全局对称，但不会撤销已有完整轨道的局部同调。 |
| `identityRotationOrder` | 对解析构造后的非辅助定义计算，不筛活动状态，不受阵律掌握情况与奖励上限影响，搜索上限固定为 24。子阵以内容身份和递归旋转周期比较，仅服务内容身份与重叠去重。 |

`designIdentities()` 仍返回静态的 `identity(did)` / `rotationOrder(did)` 索引，兼容字段 `subSymmetry` 服务静态内容身份。`subInfoFromAnalysis()` 在普通和固定试炼解析中统一导出真实 `sym` 与只含图形的 `geometry`；空壳可保留本体阶数，自身仍不能获得同调。活动去重按真实本体与变换匹配，避免未生效装饰、另存身份或固有旋转周期被用来重复导入同一图形；相同引用与变换直接去重，完整本体因循环或深度截断而不可证明时也不能重复导入。

几何描述保留图元类型与子阵组件边界，使用一对一匹配和共享递归对象，不展开内部曲线再识别阵核。每层在自身坐标中判定活动状态；引用缩放用于位置与面积产出，展开负荷沿用既有契约。未解析引用阻断其对称证明，循环与深度限制仍由 `Game.subResolver` 处理。父阵全局倍率只结算本层普通阵核 / 放大增益，子阵仅享明确的结构奖励；嵌入效率只作用于最终导入，内部铭文不继承。

行为回归见 `tests/symmetry-policy.test.ts` 与 `tests/sub-interaction-economy.test.ts`。收益审计命令：`node tools/simulator/sub-interaction-audit.mjs`；数值、范围和已知平衡边界见 [子阵互动审计](reviews/2026-10-02/sub-interaction-audit.md)。这些是几何与结算验证，完整 200 小时节奏仍按 D-130 的独立验收状态判断。

## 4. 扩展约定

- 新图形 = 新增 `content/primitives/*.ts`（参数、几何、吸附点、负荷、解锁）；求交、吸附、渲染、解析自动生效。
- 新阵律 = 新增 `content/rules/*.ts`，只读取特征图查询 API。
- 新构造、新指令、新节点、新升级、新研究、新星位、新具名阵同理，各自一个 `define*` 注册。
- 存档只保存 ID 与参数；遇到未知 ID 原样保留。

## 5. 里程碑

| 里程碑 | 内容 |
|---|---|
| M0 基座 | 依赖与脚手架、设计令牌与基础组件、注册表、事件总线、存档框架、主循环、应用外壳 |
| M1 几何与解析 | 几何内核、构造绑定、特征图、对称检测、15 条阵律、编译、具名阵、金标准测试 |
| M2 阵图工坊 | 绘制工具、吸附、手柄、浮动操作栏、对称画笔、属性面板、指令栏、解析面板、幽灵构造、保存 |
| M3 地脉蓝图 | 节点、连线、流量求解、交互映射、搜索添加、设计实例同步 |
| M4 经济与局外 | 升级、研究、阵律典、重铸、星图、使魔、离线报告、档案与设置、导入导出 |
| M5 视听打磨 | 背景着色器、演出（发现、保存、具名阵、重铸）、标题自绘、音乐与音效 |
| M6 平衡与验收 | 模拟器调参、冒烟流程、性能、分享卡片与图标、检查点与发布 |

## 6. 验证方式

- `pnpm typecheck` 与 `pnpm test`：几何与阵律金标准（设计方案 4.5 节算例）、对称与不变性、流量求解、经济与重铸、存档往返与迁移、文案键值完整性。
- `node tools/simulator`：以参考设计 + 贪心购买推演首次与第二次重铸时间，结果写入 `docs/BALANCE.md`。
- `pnpm build`：类型检查 + 生产构建 + 体积预算。
- `pnpm smoke`：无头浏览器完成“新游戏 → 绘制并保存法阵 → 接入蓝图 → 研究 → 重铸”，并确认控制台零错误。

## 7. 当前代码维护要点

- 可选的 `GameState.speedrun` 只在新建时创建，旧档仍为普通档。速通采用前台 `performance.now()` 时间差计时，与经济 Tick 的 5 秒上限分开；`applyOffline`、后台返回、切档载入与 `Game.simulate` 均跳过离线结算。进阶只修改既有 state，累计时间和操作记录跨全部重置保留。完整有效动作由 `core/economy/speedrun.ts` 的 recorder 汇总，批量购买和一轮使魔执行合并；草稿、名称和蓝图视觉坐标略过，地脉坐标会影响产出，完成提交后记录。新增有进度影响的命令应接入 `recordAction` 或 `actionBatch`，避免在鼠标移动或只读页面里记录普通交互。
- 速通历史在内存中保留完整步骤和快照；存储层以 `SWR1.` 压缩日志写入 `speedrun.log`，同时保留计时、结束用时和步骤数量。读取兼容初始明文步骤；无效标记或损坏记录应拒绝载入并保留原数据，不能降级为有离线收益的普通档。压缩缓存以追加式日志为前提，已提交的步骤不可原地编辑。Worker 的经济快照显式去除速通记录，避免每次绘图传输长日志；操作 JSON 导出使用完整明文。回归入口为 `tests/speedrun.test.ts`、`tests/speedrun-runtime.test.ts`、`tests/fixtures/speedrun.html`。
- 右侧栏中的品质必须调用 `designP`，与进阶和图录共用几何口径，铭文另列。解析器的 `factors` 提供实际全阵、增幅和吞吐因子，随 Worker 一起传递；各阵核的结构乘区须读取各自 `muls`，嵌套核不再乘父全局因子。实例加成读取已保存阵图的 `nodeEnv` 与地脉分析，不能把其位置倍率直接乘入未保存的编辑预览。地脉规则增益相加，具名阵位只取最大倍率；`ley.lens` 当前实际作用于整个增幅倍率 `m`。覆盖检查见 `tests/sidebar-bonuses.test.ts`。

- 六章目标是熟练优化玩家约 200 小时，极限构图可更短；预算记录于 `tools/simulator/pacing-target.ts`，不是章节等待门槛。平衡优先修重复越级的反馈，其次调节乘区强度，最后调整价格；独立经济乘区保留。当前实施与验收状态见 `docs/reviews/2026-10-02/progression-rebalance-results.md`。
- 本轮用户允许为发布前校准加速模拟，整体偏差不超过 30%。`AUDIT_EVAL` 控制整批构图搜索间隔，默认 300 秒。仅价格候选的 `5 / 30 / 1800`（Tick / 决策 / 构图搜索秒数）完整新档总时长偏差 37%，已否决；当前快速对照使用 `AUDIT_DT=5`、`AUDIT_DECIDE=15`、`AUDIT_EVAL=900`。精细参照设 `AUDIT_DT=0.5`、`AUDIT_DECIDE=5`、`AUDIT_EVAL=300`。使用 `node tools/simulator/compare-pacing.mjs 精细结果.json 快速结果.json` 比较同规则、同重置参数的新档通关与各章时刻。没有完整通关的前缀只能提供局部证据，不能认证全程精度；策略池仍是有限启发式。
- 快速配置的误差须按具体参数重新验收：`costPower=4.5` 的 `5 / 15 / 900` 在第四章开启时已比精细参照晚 33.32%，该轮提前停止，改试 `2 / 10 / 600`。`AUDIT_H` 表示本次追加的模拟小时数；有 `AUDIT_START` 时终止时间为存档原有 `playTime + AUDIT_H × 3600`，不能把它当作绝对总时长。恢复分支用于诊断，不计作新档全程验收。
- 无增幅策略的 `skipUpgrades` 排除 `u.ampT` 和 `u.dust`；同时在 Tick 前关闭工坊、元素自动购买（历史版本点亮星位会重新启用使魔；当前版本保留开关偏好）。其余升级仍由合法手动购买处理，拾遗赠送等级不撤销。审计结果记录清单，精度比较也核对清单；早期无增幅轮次仍购买这两项，不能当作修正后的最优无增幅结论。
- 熟练池也包含 2～5 层同心六芒星 / 五芒星（`BASIC-H/P`），不能把所有同心构图都留给极限池。普通五层六芒星同时提供一种图录风格；旧熟练模拟缺少它时会虚假停在六件作品，不能把这种搜索遗漏计入 200 小时。极限池额外扫描更多深度、缩放比、交错副本和引线组合；均遵守解锁、精度、负载与实际图录检查。
- 升阶重建成本随本归一周期已获冕晶递增，`ascendCostFactor` / `ascendManaCost` 位于 `content/economy/chapter2.ts`。成本与收益折算共用该系数；读取 `life.crownTotal`，不能改成会随购买下降的钱包余额。归一将该计数归零，原有存档字段即能支持，无需清空资源或迁移结构。星图实际魔力需求和进度条也读取此函数，不能恢复常量门槛。可购买边界先用 Decimal 比较，再取对数差计算收益，避免恰好满足成本时因除法舍入变成零收益。只支付成绩总额新增部分的原型已撤回，它与现有冕晶预算不兼容。费用指数候选和完整验收见数值报告。
- 子阵内容身份由 `core/sigil/sub-contract.ts` 解析构造后建立，名称和另存编号不是独立几何。对称朝向按实际递归结构处理；导入效率只结算一次，父全局奖励只作用于本层原生阵核。负荷使用未减负的展开复杂度，父锚定只折扣引用环。试炼递归评分和冕环曲线质量使用固定基准，禁止引入经济成长或试炼奖励反馈；结构回归见 `tests/progression-rebalance.test.ts`。
- 地脉重合节点共用几何点，免费支撑和交汇收益有饱和值；规则额外收益相加，命名配置仅取最高倍率，但保留全部发现。不要恢复路由点数量的无界乘积。模拟的 `peakasc` 策略比较完整升阶周期收益率，保留已达成的上层重置资格，防止下层重铸制造虚假的长期停滞。

- 全程数值审计入口是 `tools/simulator/full-audit.mjs`，以真实 `Game.tick` 从新档推进至图录终章。正式在线节奏用 `AUDIT_DT=0.1`、`AUDIT_DECIDE=5`；大步长会漏掉使魔购买与里程碑时机，不能当作等价加速。`sub30-ending` 等策略名中的数字指定第二章起的重铸间隔；`noclone` 只关闭同内容不同编号的重叠子阵，仍保留空壳嵌套和七笔奖励反馈。`AUDIT_START` 只用于独立存档分支，不能混称为新档结果。输出记录源码哈希、里程碑、重置收益、最终图录与可导入存档。
- 极限搜索覆盖同心六芒星/内切圆、黄金比例五芒、多层子阵及其重叠引用；蓝图同时考虑元素仓储、四种融合、铭文、增幅与地脉；生产阵和图录作品分开选择。有限模板与贪心购买只给出已找到的策略，不证明全局最优。`AUDIT_CACHE=0` 关闭模拟器的附加优化，核心层另有保持顺序的交点聚类和子阵 DAG 缓存；判断数值是否变化应对照对应版本的规则与测试。相关回归在 `tests/simulator-search.test.ts`，完整结果见 `docs/reviews/2026-10-02/full-game-balance-audit.md`。

- 当前版本是浏览器游戏《法阵工学》：入口 `src/main.ts`，外壳 `src/ui/App.tsx`，运行时与本地存档接线 `src/ui/runtime.ts`，界面状态 `src/ui/store.ts`。上文目录与 20 Hz Tick 属于最初计划；当前 Tick 为 10 Hz。
- `Game` 位于 `src/core/economy/game.ts`，管理经济、阵图、蓝图与地脉；内容统一经 `src/content/index.ts` 注册，核心层保持独立于界面。存档只序列化游戏状态，渲染缓存留在界面层。
- 三个存档位由 `core/save/slots.ts` 管理：位 1 保留原键 `sigilwright.save.v1`，位 2/3 为 `sigilwright.save.slot2.v1` / `sigilwright.save.slot3.v1`；名称和最后选中位置独立于 GameState，导出仍是当前档的 `SW1.` 格式。每个页面缓存自身活动位，其他标签页改选位置不会重定向本页自动保存。`runtime.switchSaveSlot` 先解析目标、保存来源，再持久化目标和位置，成功后替换 Game 并处理该档离线区间；读档异常保留原串并暂停覆写，写入异常中止切换。替换 Game 会清理界面历史、草稿会话、临时教程事实和旧离线报告；App 按 `gameNonce` 重建各视图。教程收起状态单独按存档位保存，音量和显示设置通用。删除当前档暂停卸载保存后重载，删除非当前档只清理目标键。回归见 `tests/save-slots.test.ts`；`/tests/fixtures/save-slots.html` 使用带前缀的 sessionStorage，复用真实 App 并可刷新验证，隔离玩家存档。
- 阵图库筛选保存在 `useUI.libraryQuery`，切换页面或桌面/手机布局时保留，不写入游戏存档。分类与元素条件交集，多选元素按产出任一项匹配。生成阵排序使用 `designRate` 的单实例当前每秒总产出，以 Decimal 比较大数；增幅阵按 `analysis.m` 排序。全部分类时生成阵在前、增幅阵在后，各自在组内排序，同值保持保存顺序。筛选排序只派生视图，不改 `designOrder`；回归见 `tests/libraryQuery.test.ts`。
- 玫瑰线的 `n` 始终表示实际瓣数，沿 `petalOf` 使用的局部余弦逐瓣采样。不要恢复全局有符号余弦绘法，它会将 6/10 瓣折叠成 3/5 瓣。既有阵图保留参数并按修正几何重新解析，6/10 瓣阵图的交点、锚定和阵效可能随之改变。`AnalysisLine` 保留生成产出 `mul`、增幅 `ampMul` 和吞吐 `tMul` 三个渠道；界面按法阵类型显示，增幅阵引线显示吞吐倍率。回归见 `tests/rose-lead.test.ts`。
- 界面术语以 `src/i18n/zh-CN.json` 为准：几何评分叫“阵效 P”，图形开销叫“负荷”，容纳上限叫“承载”；蓝图并行法阵数量叫“阵位”，阵位图上的直线叫“地脉”；重置层为“重铸 / 升阶 / 归一”，货币为“星尘 / 冕晶 / 律印”；研究分支为“图元 / 体系 / 制图 / 精研”。铭文是文字内容，铭环是铭文所在的环。
- 阵位图 `src/ui/ley/LeyMap.tsx` 每个已放置阵图只建立一份 `LeyThumbDef`，所有节点经 SVG `<use>` 引用；缩略图按实际显示尺寸生成透明位图（至少 128×128），沿用原几何、子阵、射线淡出、铭环与配色，并补偿非缩放描边的像素宽度。节点索引和标签布局有单独 memo；地脉值随 `Game` 的 `change` 事件更新，地图本身无需定时重绘。
- 1.0.3 的 `GameState.leyPresets` 最多十二份命名布置：`core/ley/presets.ts` 捕获 `leyPoints()` 的全部解析后位置和地脉线，用真实蓝图节点 ID 恢复，不能按显示合并节点或序号重排。新增节点保留当前位置，已删除 ID 跳过；恢复走阵位图的撤销栈。全部重置保留该字段，旧存档缺省为 `[]`，损坏的可选方案单独丢弃。真实界面的方案写入、恢复及撤销/重做立即 `saveNow()`。SVG 缩略图有限裁剪，透明度只施加到节点环、图像与倍率三个子项，节点组保持不透明，防止嵌套 `<svg>/<use>` 的合成范围扩大。
- 1.0.3 增幅阵的 `cfg.separate=1` 提供九个稳定元素输出口，即使输入为零也保留；缺省或 0 是旧版混合口。`nodes.ts` 先按原公式对全部元素计算同一个 T 的增幅，再拆输出向量，不能给每个通道各算一个 T。新节点默认分元素输出；`Game.setAmplifierSeparate()` 将原混合线路转换为九条同目标线路，只有全通道同目标或没有输出线路时才允许反向合并。端口切换必须更新 React Flow 内部端口坐标，连接口位于对应产出行。
- 1.0.3 图录前七格由 `GRADUATION_TASKS` 和 `BAL.ch6.album.graduationP` 定义课题及 P，`albumMethodShare()` 按本层阵核的实际值计算指定方法带来的增益比例（至少 15%），不把子阵内层阵律冒充本层方法。多方法贡献按倍率乘积去除计算；室利最后一格还需 `named.yantra`。`AlbumEntry.slot` 与 `methodShare` 是收录时的认证，后续修改来源不撤销认证；本层文档、P、具名阵及风格信息固定，子阵缩略图引用仍沿用既有阵图库解析方式。风格签名只供展示，不能恢复旧的三条阵律冲突限制。每个来源只能占一格，内容身份另拦截另存副本；已占格位更新须提升 P。
- 图录缺少 `slot` 的旧条目是历史珍藏，仍计倍率但不占新课题格位；按原来源重新认证时移入新格位，不能重复计奖。`flags.ending` 保留旧毕业记录；当前 `endingReached()` 只认齐全的七个课题和最后一格的室利认证。新增字段兼容现有 schema 4，无需强制迁移。校准入口 `node tools/simulator/graduation-audit.mjs` 使用第六章模拟检查点，补齐方法发现、双鱼精研 2 级和格位律印，不是新版新档通关时间证明；历史 `summarize-audit.mjs` 只验证 1.0.2 记录。
- `NamedSigilDef.hidden` 是完成前完全隐藏的图谱开关；图谱与统计共用 `visibleNamed()`，未知共鸣跳过隐藏具名阵，严格识别和发现通知正常保留。高斯没有加成。对外版本公告也应避免透露该秘密，故历史首页公告删去该条，开发用 CHANGELOG 和原提交记录保留。
- 静态预览统一使用 `src/ui/sigil/render.tsx` 的 `SigilThumb`：阵位图、蓝图及阵图库共用按文档、绘制内容、样式与尺寸区分的缓存。文档通过 WeakMap 获取标识；解析结果按图元激活状态、多边形阵核填色与顶点、计入铭文字数生成绘制签名，并用 WeakMap 缓存签名，避免数值重算或后台解析回填触发换图。完成的位图使用 LRU，预算 12 MiB（估算解码像素和 data URL 字符串）及 128 项。全库版本签名变化会重建嵌套预览，保证修改子阵也刷新父阵；新图生成期间保留上一张完整缩略图，首次加载才使用占位。回归见 `tests/thumbnail.test.ts`，真实蓝图及左侧阵图库的浏览器复现场景为 `tests/fixtures/thumbnail-recalculation.html`，启动 Vite 后直接打开即可。绘制仪式和 Node 导出继续使用 `SigilVector`。
- `src/ui/sigil/nested.ts` 按设计、剩余绘图深度和可达的已阻断祖先共享定义，保留循环截断、透明度与实例变换。`bitmap.tsx` 从叶子向上合成子阵位图，每层只绘制直接线条和子图；同一 PNG 在 SVG 中只编码一次。工坊按顶层引用复用子阵内部位图，位置、旋转和缩放用实时 SVG 变换表达；普通图形编辑不再触发位图更新，分辨率变化期间保留旧像素。外环、手柄和顶层图元仍为可编辑矢量。栅格化任务串行执行并可取消，取消和完成均释放临时画布；大型预览等待或失败时保留占位，避免再次展开指数级 SVG。缓存与绘图计划均不写入存档，也不参与阵效或经济计算。
- 已知画质问题：上述工坊分层位图虽压住实例扩展，但会因逐层旋转 / 缩放重采样丢失极密子阵的细线和空隙；中间层 512 像素上限也影响放大；历史上的工坊整层合成另有 1024 像素上限，当前顶层引用直接复用子阵位图。画质对照原型建议工坊改为 Worker 内按屏幕分块直接矢量绘制、最终一次缩小，保留原线宽 / 透明度与有限缓存。该方案尚未接入生产；详见 `docs/reviews/2026-10-02/render-quality-proposal.md`，后续验收必须同时比较旧矢量画面与内存 / 响应。
- 工坊复杂预览经 `usePreview.ts` 与 `analysis.worker.ts` 在 Web Worker 内调用原 `Game.analyzeDoc` / `trialCheck`；小阵图保持同步。每个工坊最多一个执行任务及一个最新请求，连续编辑合并到最新文档，过期结果丢弃，退出时终止 Worker。后台快照省略保存历史，交点坐标和成员索引经可转移的 Float64 / Uint32 缓冲传回；原始几何与交点完整保留。后台不可用时延时同步回退。普通工坊的未修改已存阵图可复用后台结果到 Game 缓存，需文档、上下文与全库版本同时匹配，试炼预览不走该复用。
- `Game.analysisFor` 缓存按 LRU 和几何记录预算限制（64 项 / 100000 记录，允许单个当前大阵图），修改、删除作品时释放对应条目。子阵引用库无循环时共享设计、深度和编辑根的结果，循环库保留完整祖先路径；上下文或版本改变时清理，子阵缓存上限 1024 项，逐项淘汰。
- 工坊撤销记录使用不可变图元共享，命令内部仍深拷贝以保留调用方的修改隔离。历史上限 120 份及每个栈 240000 个图元引用，至少保留一份大型文档。脏状态比较文档内容，避免每次编辑序列化整图。吸附复用画布几何，只在光标附近按原顺序求交；辅助线和结算范围外图元仍可吸附，关闭吸附时不建索引。`SnapIndex.points` 仅为兼容诊断保留惰性完整求交，正常交互不访问。
- 交点聚类保留首匹配、移动质心和 tag 顺序；六子环识别仍使用原距离容差与成员顺序。第二章间隙多边形不再因超过 160 点而清空结果；点去重与多边形查找复用空间索引，仍保留首匹配、原距离容差、精度门槛和衍生产出递减。7／8 个同心旋转三角形及圆交点增多的回归见 `tests/chapter2.test.ts`。差分与生命周期回归见 `tests/performance.test.ts`，隔离性能和浏览器验证见 `docs/reviews/2026-10-02/performance-memory-audit.md`。
- 多个兄弟子阵重复引用且阵图相互嵌套时，旧渲染会指数展开。回归验证使用合成循环引用；设置 PowerShell 环境变量 `$env:SW_LOADING_SAVE = '存档文件的绝对路径'` 后运行 `npm run test -- tests/render.test.ts`，还会检查指定存档的导入、全部阵图渲染、进度保留和一小时离线模拟。性能与原生界面验证记录见 `docs/reviews/2026-10-01/verification.json`。
- 工坊顶栏的“清理重叠”调用 `core/sigil/ops.ts` 的 `cleanOverlaps`，以 `1e-6` 容差识别完全重合的副本，保留首个图形和稳定编号；辅助线与普通图形各自去重，子阵额外核对内部旋转。清理逐个移除副本，不调用会连带删除整个对称组的 `deleteShapes`；存活构造验证后重接到保留的源图形，无法复现原位置时解除绑定。清理经工坊历史提交，可撤销；核心回归见 `tests/cleanup.test.ts`。
- Windows 可直接运行 `npm run dev`、`npm run typecheck`、`npm run test -- tests/chapter5.test.ts`、`npm run build`；已有部分性能脚本依赖 Linux `/proc` 或 `/usr/bin/chromium`，在 Windows 上应使用浏览器性能指标，不照搬这些路径。
- 使魔的 `GameState.familiars` 记录持久开关偏好，与星位授予的工作资格分开：失去星位只暂停工作，重新点亮仅为缺省偏好赋值。界面通过 `Game.familiarEnabled` / `setFamiliarEnabled` 读写，升级行和独立使魔共用 `FamiliarButton`。临时暂停理由由内容的 `FamiliarDef.pauseReason` 注册，界面与执行器使用同一规则，不改写开关。
- `automation.clockProtectAscend` 随游戏存档保留，默认开启；钟灵在真实 `canAscend()` 为真时等待升阶，关闭该项恢复原星尘峰值策略。钟灵的独立峰值为 `run.clockPeakLg`，只在工作时采样；所有重置经 `newRun()` 清空本轮观察。旧存档的 `flags['clock.peakLg']` / `flags['clock.peak']` 在 `deserialize` 中迁到当前轮并删除旧键，旧存档缺少保护项时使用默认值，无须升级 schema。回归见 `tests/familiars.test.ts`；启动 Vite 后打开 `/tests/fixtures/familiars.html` 可检查真实控件、升阶重解锁及存档往返，夹具只修改内存，不启动存档循环。
- `automation.scribeOnlyKnown` 控制书灵是否只研究曾点过的科技，默认关闭以保留原策略。`researchHistory` 在成功研究时记录条目（手动和自动均记录），跨重铸、升阶、合一保留；它与当前持有的 `research` / `researchLv` 分开，不能当作解锁资格。开启限制后，玩家手动首次研究即允许同一条目的后续等级及重置后补回，书灵仍检查章节、前置、阵律和费用。旧存档由当前持有的研究补齐历史，之前已经被重置清除的条目无法恢复。两个使魔选项共用 `FamiliarOption`，通过 `Game.setAutomation` 写入存档。回归见 `tests/scribe.test.ts` 和 `tests/familiars.test.ts`。
- 工坊当前画布保存在 `GameState.studioDraft`（名称、完整 `SigilDoc`、来源作品 ID 和试炼 ID），与阵图库的正式作品及其撤销/版本记录分开。`studioStore` 只订阅这些持久字段：完整绘图操作、撤销/重做、名称修改及铭文输入后调用 `saveNow`，没有保存提示或音效；连续拖动仅更新内存草稿，在手势结束时落盘，常规保存/导出也能取得最新内容。恢复时以正式作品为 `savedDoc` 基准，保持手动保存的脏状态与同步逻辑。`resumeStudio` 专用于导航和继续绘制，`openStudio` 表示明确的新建/编辑请求，切换仍保留原确认流程；存档替换的草稿恢复由工坊 store 负责，防止旧游戏画布写入新存档。旧存档无草稿时保持空画布，失去来源作品时保留内容作为新草稿，无效草稿只丢弃草稿字段。草稿跨全部重置保留，导入/导出随游戏存档往返；回归见 `tests/studio-draft.test.ts`、`tests/familiars.test.ts`。`/tests/fixtures/studio-draft.html` 复用真实工坊且将存储映射到测试专属键，不启动定时/卸载保存，可验证每操作落盘与刷新恢复。
- 工坊闪烁已修复：顶层子阵引用把位图内容与实时变换分开，删除引用立即移除内部图像；同步转后台解析沿用同一编辑会话的最近完整结果，按作品、试炼、studioNonce 和游戏对象隔离，空画布不保留旧结果。pending 时解析详情保留，标题显示更新状态，过期任务及发现、试炼仍受原有 pending 防护。逐帧诊断和验证见 `docs/reviews/2026-10-02/studio-flicker.md`，隔离复现页为 `/tests/fixtures/studio-flicker.html`。
- 已知渲染性能问题：密集交叉线的 `findInterstices` 和高阶放射结构的对称匹配计算昂贵；按图形权重 96 分流的 Worker 不能覆盖较小高密度文档，作品库 `analysisFor` 冷缓存也仍同步解析。独立射线 SVG mask 在动态绘制时另有明显成本，静止正常。实测与复现见 `docs/reviews/2026-10-02/render-performance.md`、`tests/fixtures/render-performance.html`；本次只诊断，尚未实施性能修复。优化不得靠截断交点/合法核心改变玩法结果。


## 编辑器右侧栏的数据边界

- `AnalysisPanel` 按结果、负荷、品质与曲线贡献、阵核、结构、全局、衍生产出、负荷阵律、铭文和命名阵式排列；补充的几何明细处于滚动区域，默认折叠。
- 试炼显示使用 `Game.trialCtx`，包含固定精度、对称上限和阵律系数；试炼生成阵的主数值为品质 P。日常产速才应用工坊与元素倍率。`ruleDesc` / `ruleParams` 可接收显式分析上下文。
- 归一曲线要求由 `Game.curveQuality(doc)` 提供贡献值、占比和资格，`bestCurveP` 复用同一算法。它比较固定承载 80、精度 3% 下完整法阵与移除曲线后的几何产出，不计日常强化及铭文。
- 预览的 `curveQuality` 是可选编辑器字段，走同步预览与 worker 两条路径，经 `packPreview` 传输；不写入法阵文档或存档。复杂法阵的基准计算应保留在 worker 中。
- 全局加成页优先展示当前法阵相关产出、当前阵律最终系数和强化来源；其他储备属性、未来星座默认折叠。
