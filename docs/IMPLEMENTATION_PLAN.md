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
