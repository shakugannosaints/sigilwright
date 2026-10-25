# Wiki 术语核查

版本保持 **0.4.0.6**，开发基线为 `818ebba7`。

核查现行大书库的 50 篇文章、完整进度下的 252 个术语及中英文释义，对照注册表、实际法阵分析、生产节点、重置与收藏流程。历史公告、旧三维资料和兼容存档说明保留其历史语境。

## 校正内容

| 范围 | 发现的问题与处理 |
| --- | --- |
| 阵图工坊／工坊 | 补充“阵图工坊 / Sigil Studio”独立词条；绘图说明使用完整名称，资源升级继续使用“工坊 / Workshop”，机制链接分别指向绘图流程与升级目录。 |
| 元素与熔合炉 | 二级元素补全燎、泽，统一三级元素的名称。配方说明覆盖六种二级、四种三级产物及全部 22 条原料组合，区分额外生成产物的几何交融与消耗原料的熔合炉。三级配方基础产量为 0.5。 |
| 共鸣与实际产出 | 区分生产结算基数、共鸣基数和几何品质 P。共鸣基数包含四元及熔合元素，使用本层铭文与配色强化前的计量值；实际每秒产出从生产结算基数计算。共鸣读数使用独立标签和释义。 |
| 增幅参数 | 符号表将 T 统一解释为固定吞吐，包含几何吞吐、经济与同色环带影响；几何吞吐在其专属词条说明。 |
| 具名阵与拾遗 | 区分几何发现、原生工具资格、正式收藏与奖励结算。具名阵条件说明专述几何条件，奖励继续由实际收藏权益生成。 |
| 染色 | 移除现行二维着色强度释义中的球面内容；明确有效覆盖率可按线长或区域面积计量。英文统一使用 Paint strength、Strength retention 等现行名称。平方覆盖率公式明确属于同色成核；对称配色保留独立判据。 |
| 重置与离线 | 升阶保留说明覆盖全部研究、精研及高层星位；离线收益说明纳入自动化和供给切换。当前页面沿用现行生产系统说明。 |
| 中英文名称 | 统一 Grand Library、Sigil Studio、Insight Altar、Ink Refinement、Advanced Research、Second Constant，以及星位、二级／三级元素的对应名称。 |

岚辐条的现行 Wiki 已包含总长度加权覆盖率说明，本轮对照 `core/paint/planar.ts` 复核后沿用。墨色通过星图购买，相应研究提供前置资格；同步校正旧术语规范中的解锁来源。

## 共用来源

- 熔合炉名词复用节点的 `descKey`；全部原料组合、基础产量及生产许可读取 `core/elements.ts`。
- 生成阵公式与两个基数词条共用 `calculationText`，正文、搜索和释义使用相同数据。
- 地脉阵律复用阵位图的 `leyRuleDesc`，统一参数格式与精度。
- 五项配色共同简介直接复用 `rs.coating.law.*.desc`，详细文章补充公式和例子。
- 更新 [术语规范](../../../terminology.md) 与 [技术交接](../../../agent-handoff.md)，新增语义回归和可重跑的浏览器清单。

游戏规则、经济数值、存档 schema、分享协议与版本号沿用现有实现。

## 验证

- 13 个相关测试文件共 **600 项测试**通过，包含术语、Wiki 内容与链接、双语、实际配方、具名收藏、示例、重叠经济和配色经济；最终文案另复查 3 文件 **20 项测试**。
- `pnpm lint`、`pnpm build` 通过，包含类型检查、生产构建、体积检查和分享元数据生成。
- 新档和通关夹具各检查中英两种语言：新档每种语言 199 个可见词条，通关每种语言 252 个，均包含 50 篇文章。未发现别名冲突、名称往返错误、失效章节目标和未替换参数；索引生成调用具名示例工厂 0 次，游戏状态保持一致。
- Edge 浏览器完成 **69 项术语跳转与阅读检查**，另以既有搜索回归完成 **82 项检查**，页面异常为 0。覆盖 1440×1000 中文、390×844 中文及 320×568 英文 150% 字体，后两组搜索回归使用触屏仿真。检查正文进入释义、释义进入机制章节、精确搜索定位、窄屏阅读宽度与示例主动展开。
- 全部浏览器 context 在首次导航前静音，Chromium 同时使用 `--mute-audio`。本轮真机数量为 0。

记录：[相关回归](regression.txt)、[最终文案](final-copy.txt)、[Lint](lint.txt)、[构建](build.txt)、[术语浏览器结果](terminology-results.json)、[搜索浏览器结果](search-results.json)。完整逐项文本清单由下方脚本生成。

## 复现

```powershell
pnpm exec vitest run tests/wiki-terminology-audit.test.ts tests/terminology.test.ts tests/wiki-reference.test.ts tests/glossary.test.tsx tests/wiki-content-coverage.test.ts tests/ley-terminology.test.tsx tests/i18n.test.ts tests/localization.test.ts tests/post-elements.test.ts tests/named-progress.test.ts tests/reference-examples.test.ts tests/core-overlap-economy.test.ts tests/paint-economy.test.ts --maxWorkers=1
pnpm lint
pnpm build
pnpm exec vite --host 127.0.0.1 --port 5200 --strictPort
```

另开终端运行：

```powershell
node tools/audits/wiki-terminology.mjs http://127.0.0.1:5200 F:/temp/codex/sigilwright-wiki-terminology-audit
node tools/audits/wiki-search.mjs http://127.0.0.1:5200 F:/temp/codex/sigilwright-wiki-search-audit
```

运行前重启 Vite，确保审计脚本与页面导入同一组运行时模块。

## 界面记录

![生成阵计算口径](desktop-generator.png)

![手机元素词条](phone-elements.png)

![英文 150% 计算口径](phone-large-font.png)
