# 墨律 v4：构筑方法与后续投资

本轮将较大的彩墨支出从开启新方法的研究移到后半段重复研究，并在边界色相对应、定向列阵、多心复合之后分别开放加工试炼。制墨公式与构图规则不变；已购买等级不补缴、不退款。具体费用与试炼规则见 [设计记录](../../../design/ink-balance-v4.md)。

[时间对照与界面展示](gallery.html) 提供三条路线的阶段占比、可导入存档和真实工坊演示。这里的时长来自同一个“普通经济已恢复”的检查点，不包括完整重开恢复、人工绘图或决策时间。回放不领取新增试炼奖励。

## 实际付款回放

| 路线 | 完成当前全部研究 | 加工阵染色支出 | 重铸／升阶／归一 | 存档／独立导入核验 |
| --- | ---: | ---: | --- | --- |
| 少优化构筑 | 15 小时 17 分 | 0 | 3／2／1 | [存档](simple-save.txt) · [核验](simple-import.json) |
| 积极优化构筑 | 5 小时 5 分 | 23360 | 3／2／1 | [存档](balanced-save.txt) · [核验](balanced-import.json) |
| 强构筑候选 | 4 小时 36 分 | 8960 | 3／2／1 | [存档](strong-save.txt) · [核验](strong-import.json) |

三条路线均实际支付当前全部 **78 级**研究，研究账单分别为原墨 **3372**、基础彩墨 **2640**、二级彩墨 **90114**。加工阵染色支出只用于核对各色账单，不是原墨当量；生成阵族与增幅阵的染色另有记录。

三条路线使用相同价格、起点和目标购买顺序，构图、墨水分配与供料策略不同。积极优化路线在部分中段更快，强构筑候选在总时间上更快；有限控制器没有证明每一段或整体调度最优。每条路线都使用实际元素流、有限订单、共享库存、绘图付款与普通收入再投资，没有在计时期间授予墨水或研究。

## 阶段占比

各行取相邻实际研究付款时刻之差，互不重叠。区间包含筹资、订单、真实绘图付款、普通投资与必要重置，不能等同于纯挂机。

| 内容 | 少优化构筑 | 积极优化构筑 | 强构筑候选 |
| --- | ---: | ---: | ---: |
| 起步、染色与混合器 | 52 分／5.7% | 46 分／15.1% | 35 分／12.7% |
| 环列、编织与复合炼域 | 117 分／12.8% | 79 分／25.9% | 57 分／20.7% |
| 同相与边界色相对应 | 52 分／5.7% | 11 分／3.6% | 17 分／6.2% |
| 反相配色及配套构筑 | 49 分／5.3% | 9 分／3.0% | 36 分／13.0% |
| 投资与定向列阵 | 80 分／8.7% | 20 分／6.6% | 54 分／19.6% |
| 孔域对应、投资与多心复合 | 122 分／13.3% | 27 分／8.9% | 40 分／14.5% |
| 后续重复研究 | 445 分／48.5% | 113 分／37.0% | 37 分／13.4% |

强构筑候选相较 [v3 的 4 小时 48 分](../ink-stage-extreme/README.md) 缩短 12 分钟。调整主要改变新方法与后续投资的关系，而非只追求总时间缩短：

| 方法／同时开放的试炼 | v3 强构筑开启时刻 | v4 强构筑开启时刻 | v4 积极优化开启时刻 |
| --- | ---: | ---: | ---: |
| 边界色相对应／节墨炼域 | 150 分 | 109 分 | 136 分 |
| 反相配色 | 190 分 | 145 分 | 145 分 |
| 定向列阵／疾炼 | 228 分 | 199 分 | 165 分 |
| 多心复合／复合制墨 | 257 分 | 239 分 | 192 分 |

分配仍然不均匀。玩家在方法开放后，可以用固定预算试炼继续优化原料利用率、加工速度或多配方适用性，同时筹集后续投资。试炼不作为研究前置，也不直接发放墨水库存。少优化路线后半段仍长，说明当前规则下优化加工与墨水分配确实影响投资效率；本轮未把各路线调成相同总时长。

## 固定条件的构图对照

[trials.json](trials.json) 用八种已有强构筑几何、五种配色方案、三个固定试炼形成 **120 个合法解算案例**；同一试炼的承载、总墨量与供料一致。评分使用正式加工分析的 E／Y，复合制墨将共享原料的消耗相加。

- 节墨炼域中，交替配色圆花为 **17.765/min**，相同几何均匀配色为 **16.603/min**，前者提高约 **7.0%**。反相配色在固定供料下有可见价值。
- 疾炼中，混合编织均匀配色为 **344.116/min**。
- 复合制墨中，同一混合编织均匀配色达到四种配方各 **32.086/min**。

这些是有限样本中的优胜结果，不能据此断言每个试炼都有不同的最佳几何，也不能当作全局最优证明。新增试炼奖励未计入上述筹资时长。

## 验证与复现

三个独立导入核验均通过：检查原生 SW1 快照哈希、执行源码哈希、78 级实际报价、最终钱包和产速；八色装置均绑定合法加工阵，未推进时间或授予资源。源回放分别保存在 [simple.json](simple.json)、[balanced.json](balanced.json)、[strong.json](strong.json)，强构筑使用的八个候选保存在 [finalists.json](finalists.json)。

相关研究费用、墨水、加工试炼、预览缓存与术语测试通过，TypeScript 类型检查通过。[浏览器核验](browser/browser.json) 在实际 App／Worker 中完成八项检查，包括三个纪录提交、虚拟预算、超预算阻止提交、撤销、后台 Worker 墨迹评分、阵律典显示和移动视口布局。截图见 [桌面](browser/desktop-compound.png)、[移动视口](browser/mobile-compound.png)、[阵律典](browser/codex-trials.png)。这些检查不替代完整手工游玩或实体触屏验证。

在仓库根目录运行，输出及缓存保存在 F 盘；强构筑原生几何分析较慢，其计算耗时不计入游戏时长：

```powershell
node --max-old-space-size=12288 tools/audits/ink-stage-replay.mjs F:/temp/codex/ink-pacing-v4/simple.json --recovered --reinvest --pacing --simple
node --max-old-space-size=12288 tools/audits/ink-stage-replay.mjs F:/temp/codex/ink-pacing-v4/balanced.json --recovered --reinvest --pacing
node --max-old-space-size=12288 tools/audits/ink-stage-replay.mjs F:/temp/codex/ink-pacing-v4/strong.json --recovered --reinvest --pacing --extreme docs/reviews/2026-10-12/ink-pacing-v4/finalists.json
node --max-old-space-size=6144 tools/audits/ink-extreme-verify.mjs F:/temp/codex/ink-pacing-v4/strong.json F:/temp/codex/ink-pacing-v4/strong-import.json
node tools/audits/ink-pacing-trials.mjs F:/temp/codex/ink-pacing-v4/trials.json
node tools/audits/verify-ink-pacing.mjs F:/temp/codex/ink-pacing-v4/browser
node tools/audits/ink-pacing-report.mjs docs/reviews/2026-10-12/ink-pacing-v4
```

恢复检查点的含义是先实际进入 ℵ₀，然后显式恢复此前第五轮归一基准中的普通投资、钱包和账本；首次原墨仍只有 1 点，之后实际生产与扣款。当前计时只验证已有墨律内容，不包含通向 ℵ₁ 的流程，也不是玩家总耗时或理论下限。
