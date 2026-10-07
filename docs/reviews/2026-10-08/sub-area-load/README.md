# 子阵面积负载与锚定验收

## 实施规则

每份有效子阵引用的生产负载为：

```text
本层锚定倍率 ×（外环负载 1 + 引用半径² × 子阵已结算生产负载）
```

基础继承比例为 100%。子体先结算自己的图元、交点、减负和下层引用，再由母阵按引用面积传递；母阵圆心锚定可以降低整份引用成本。多元素子阵仍只收一次引用成本，多份有效摆放分别计费，不能把展开明细各层负载再次相加。产出的面积系数、已有传递研究、嵌入效率和几何加成保持原有计算方式。

检查覆盖了多层面积复合、各层承载效率、同内容重合引用、近似重合成本上界、多元素、无产出子体、辅助线、越界和精度不足图元、缺失引用、有限回环及缓存交接。内部图形不能支承母阵引用的锚定；缺失或达到展开边界的引用仍只计外环。无可传递产出的子体若有有效几何，仍承担其面积负载。

品质 P、固定试炼、图录认证和解锁使用原有几何评分口径，品质负载的锚定仍只减外环。此次没有改研究价格、解锁章节、传递倍率、版本号和存档格式。生产缓存键增加 `sub-area-load:1`，旧口径的暖缓存会被拒绝。展开面板读取已结算的引用成本及实际面积，不另行解算。

## 实际界面

在同一三角叶阵、完整研究条件下，对单份引用调整半径或添加圆心支承线。桌面与手机结果一致：

| 操作 | 引用面积系数 | 引用负载 | 母阵总负载 |
|---|---:|---:|---:|
| 半径 0.4 | 16% | 1.19 | 1.19 |
| 半径 0.2 | 4% | 1.05 | 1.05 |
| 半径 0.4，增加圆心支承线 | 16% | 1.05 | 1.55 |

界面按两位小数展示。支承线及新增交点也有成本，锚定降低引用负载不保证降低整张图的负载。原有二十份引用、九层递归的玩家样例现按实际面积承担生产负载，母阵负载约为 `1.49246e11`，在承载 355 下发生严重过载；这符合规则调整，不能继续使用旧的仅外环负载 385.04 作为生产预期。

浏览器使用 Edge，视口为 1440×1000 和 390×844；中英文各验证一次。八项记录通过，控制台错误、页面错误和失败资源请求均为空，展开面板无横向溢出。测试夹具使用内存存储，不读取玩家存档。

- [浏览器记录](browser-results.json)
- [桌面中文](1440-zh.png)、[桌面英文](1440-en.png)
- [手机中文](390-zh.png)、[手机英文](390-en.png)
- [复现脚本](verify-ui.mjs)：先在项目根运行 `pnpm exec vite --host 127.0.0.1 --port 5188 --strictPort`，再运行 `node docs/reviews/2026-10-08/sub-area-load/verify-ui.mjs`。

## 自动验证与边界

- 相关回归：27 个测试文件，568 项通过，3 项继承失败在最终运行中通过名称过滤排除；详见 [JSON 报告](regression.json)。没有修改这些测试的 skip 状态。
- 新增面积负载测试 12 项通过；覆盖计算公式及真实分析、经济结算、几何认证、展开明细路径。
- `pnpm typecheck` 和 `pnpm run manus:build-source` 均通过。
- 未执行整个仓库的全量测试，也未重新进行完整六章通关；因此不将这些结果视为全局数值平衡验收。

首次扩大回归发现下列三项失败。用只读源码覆盖将已修改模块替换为修改前提交 `1182214d3f29e31e2319cfc5e1665c55c2cc9db8` 的对应内容后，三项仍以相同原因失败：

| 文件与测试 | 既有失败原因 |
|---|---|
| `tests/chapter3.test.ts` / `nesting depth follows sub.depth` | 仍依赖已调整的旧嵌套深度升级预期。 |
| `tests/chapter5.test.ts` / `opens at ward V with research, multiplies generator output, and scales unity seals` | 旧资源与研究购买预期不符合现行地脉研究费用。 |
| `tests/i18n.test.ts` / `states capabilities positively outside flavour text` | 正向措辞检查拒绝现有 `save.prepare.failed` 的结算失败提示。 |

最终运行仅用 `-t '^(?!.*(?:nesting depth follows sub.depth|opens at ward V with research|states capabilities positively)).*'` 排除这三个已核实的继承失败。可直接运行 `pnpm exec vitest run tests/sub-area-load.test.ts tests/sub-economic-program.test.ts tests/sub-inspection.test.ts tests/sub-load-report.test.ts tests/production-delta.test.ts tests/save-simulation.test.ts` 复核本次核心行为。
