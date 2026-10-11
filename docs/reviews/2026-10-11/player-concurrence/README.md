# 阵图 75 共点核验

结论：在当前源码的当前层几何规则下，未发现漏判或多判。分享码包含 43 个有效图元：10 个正三角形、1 个圆、30 条向外射线、2 个对自身的子阵引用。

| 项目 | 游戏判定 | 独立计算 | 漏判 / 多判 |
| --- | ---: | ---: | ---: |
| 交汇 `gl.junction` | 54 | 54 | 0 / 0 |
| 三线共点 `st.concur` | 6 | 6 | 0 / 0 |

独立计算枚举了 162 个候选位置，另行计算线段、射线、圆之间的交点和实际轮廓距离，没有调用游戏的交点聚类或三线共点判定函数。完整轮廓与原生曲线仍由项目提供；另查原始墨迹，三条不同直线相交的位置也只有 6 处，防止仅沿用轮廓索引掩盖漏判。6 处三线共点均在半径 `0.308691` 的内圆上：`(0, ±0.308691)`、`(±0.267334247919622, ±0.1543455)`。

外侧三组六芒星的外接圆半径分别为：

- `s70 / s105`：`0.7063996744053609`。
- `s111 / s112`：`0.7074`。
- `s113 / s114`：`0.7084`。

这些是不同半径的平行边，近处的成对交点并未重合。例如 `(0.4089949306939309, 0)` 是 `s113 / s114` 的交点，距 `s111 / s112` 的最近边约为 `0.0005`，是接触容差 `0.000001` 的 500 倍，不能作为第三条共点边。

![当前层共点与外侧局部放大](diagram.png)

分享码没有玩家研究状态。核验使用第六章、全阵律已掌握、精度 `0.0001`、承载 `10000`、交汇收益上限 `1000` 的明确上下文，以免解锁状态或收益封顶遮住几何结果；这些数值不代表玩家的实际产能。子阵内部不平铺加入父层共点。额外通过现有经济检查器核对十层有限自引用，每层的三线共点都是 6 处，可用 `node tools/audits/junction-incidence.mjs docs/reviews/2026-10-11/player-concurrence/share.txt` 复现。

复现：在仓库根目录执行 `node docs/reviews/2026-10-11/player-concurrence/audit.mjs`，重新生成带输入与源码 SHA-256 的 `result.json`。执行 `node docs/reviews/2026-10-11/player-concurrence/render.mjs` 可从原生图元曲线重新渲染标注图；浏览器临时目录默认在 `F:/temp/codex/sigilwright-concurrence-render-20261011`，使用后可删除。

相关验证：`node node_modules/vitest/vitest.mjs run tests/junction-incidence.test.ts tests/triangle-concurrence.test.ts tests/boundary-entities.test.ts --maxWorkers=2`，3 个文件、47 项通过。本次仅做诊断和证据归档，没有修改游戏判定代码。

## 三线共点说明核对

后续检查确认说明有两处缺漏：

- 阵律说明未展开“完整轮廓”的含义，作品要求和提示还写成“三枚三角形”或“第三个三角形”，容易被理解为需要三个单独绘制的图元。实际判据包含已有墨线拼成的完整等腰三角轮廓，正三角形也属于等腰三角形。仅保留原分享码中的 `s68 / s109` 两个三角形，仍可拼出三个较小闭合轮廓，并形成 3 处有效共点；两枚原生阵核各参与 3 处，基础加成各为 ×1.75。
- 加成公式写死 `25%`，没有显示已有参数 `st.concur.per`。两级三线共点精研使实际每点加成达到 `35%`，原说明仍显示 `25%`。现复用实时参数渲染，作品图录的阵律提示也改用同一 `ruleDesc`。

按后续文案要求，当前中英阵律详情、发现提示、名词解释和作品要求已移除正三角形及拼合轮廓的额外解释，让玩家自行探索，保留基本判据和实时加成公式。上面的几何复现保留在诊断材料中，判定和加成计算保持原实现。回归在 `tests/terminology.test.ts` 通过真实两级研究购买，核对中英说明、3 处共点和对应阵核倍率。其他加成说明核对见 [核对记录](../bonus-descriptions.md)。

说明修正验证：`tests/terminology.test.ts`、`tests/localization.test.ts`、`tests/glossary.test.tsx`、`tests/rule-display.test.ts` 共 46 项通过，`tsc --noEmit` 通过。通用 `tests/i18n.test.ts` 的正向措辞检查在修改前后均失败，命中相同 6 条加工文案：`processing.limit`、`wiki.ink-processing.network.0`、`wiki.ink-processing.coating.1`、`wiki.ink-processing.settlement.2`、`processing.warning.empty`、`processing.relation.opposition`；本次没有修改这些条目。
