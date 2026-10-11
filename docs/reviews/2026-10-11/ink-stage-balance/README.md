# 墨律数值 v3 核验

现行费用与取舍见 [数值说明](../../../design/ink-balance-v3.md)。本轮覆盖现有 78 级墨律研究，不规定未完成的整个 ℵ₀ 阶段的最终时长。

## 固定预算与构图

- [matrix.json](matrix.json)：六组研究上下文、八种几何、无色／等成本染色，共 96 个原生加工解算案例。单配方固定供料比较加工速度 E 与原料利用率 Y；单配方能力不等于八色同时的实际产量。
- 同一文件独立核对真实第五轮归一的无穷前基准，再验证当前公共阵律与生成阵／增幅阵染色后的经济变化。提供全研究与彩墨的产能投影和实际筹资回放分开记录。
- 现有研究固定需要原墨 1909、基础彩墨 6249、二级彩墨 177600。两道加工均节省原料，不能将三者加和称为原墨当量。几何、供料压缩与染色效果系数保留，只调整费用。
- 满研究、等普通投资下，同一毕业蓝图未染色魔力约 4.77e301/s，五条阵族各独立原稿追加 25 点对应彩墨、增幅阵追加 100 点炎墨后约 2.26e304/s。这是原生付款的诊断投影，不能将它的初始全研究和库存视为已经筹资完成。

## 界面与保存

[browser.json](browser.json) 的 9 项检查使用内存隔离的真实 App 夹具。资金在夹具中明确提供，不加载玩家存档。检查四色轮换的实际 8／11／14 点付款、下一等级报价、大额二级彩墨账单、中英 150% 字体及 390×844 手机 WIKI。WIKI 原墨用量公式明确染墨器与混合器两道加工的利用率。四份截图只作显示验证，不能作为经济筹资证据。

## 实际筹资回放

| 路线 | 全部现有研究实付 | 加工阵染色投入 | 到多心复合 | 完成当前研究账单 |
| --- | ---: | ---: | ---: | ---: |
| 有限候选中逐步优化几何与配色 | 78 级 | 17440 点各色墨资源 | 3.95 小时 | **5.75 小时** |
| 未染色六瓣圆花对照 | 78 级 | 0 | 14.75 小时 | **16.42 小时** |

这是已经恢复普通经济的检查点下的程序筹资时间，两组研究材料账单均实际支付原墨 1909、基础彩墨 6249、二级彩墨 177600。加工阵染色栏只统计实际彩墨库存付款，不是原墨当量。两组另实际支付生成阵族追加染色 1375 点、同心增幅阵 100 点炎墨、底层炎生成阵三次编辑累计 30 点炎墨。优化路径没有免费获得加工阵颜色；编辑、订单与共享材料均走原生结算。

- [优化路线账本](optimized.json) 与 [可导入存档](optimized-save.txt)。反相配色于 3.40 小时实际购买，早于定向列阵、孔域对应与多心复合，参与后续二级彩墨筹资。
- [较简单路线账本](simple.json) 与 [可导入存档](simple-save.txt)。反相配色于 9.28 小时购买，普通经济和生成／增幅阵染色投入与优化路线相同。

所有研究付款逐币种核对余额差；两组都进行实际升阶筹集冕晶、重铸筹集星尘、归一筹集律印，再以真实收入与重铸／升阶恢复被清除的普通投资。归一后资源没有注资。末级魔力费用为 3e306～3e307，最终两组都回到约 1.73e304/s 魔力的同一普通产能，区别来自此前加工与供料的筹资过程。

[save-import.json](save-import.json) 另以原生 `SW1.` 解码和导入核对两份存档的原始快照 SHA、78 级研究、唯一容器、逐币种库存和实际产速。导入不推进时间、不加资金；读档补齐已有发现的时间记录不会改变这些经济字段。

相关生产、加工、空间阵律、费用、存档、增幅阵、双语文案及 WIKI 检查共 90 个不同测试通过；类型检查通过。96 个构图案例与 9 项 App 检查另行记录。本轮未运行整个项目的全量测试。

## 复现

```powershell
node tools/audits/ink-stage-balance.mjs F:/temp/codex/ink-stage-balance/matrix.json --economic
node tools/audits/ink-stage-replay.mjs F:/temp/codex/ink-stage-balance/optimized.json --recovered
node tools/audits/ink-stage-replay.mjs F:/temp/codex/ink-stage-balance/simple.json --recovered --simple
node tools/audits/verify-ink-stage-balance.mjs F:/temp/codex/ink-stage-balance/browser
node node_modules/vitest/vitest.mjs run tests/ink-research-costs.test.ts tests/ink-production.test.ts tests/ink-processing.test.ts tests/ink-spatial.test.ts tests/ink-world.test.ts tests/ink-amplifier.test.ts tests/i18n.test.ts tests/localization.test.ts tests/wiki-reference.test.ts tests/wiki-tooltip.test.tsx --maxWorkers=2
node node_modules/typescript/bin/tsc --noEmit
```

浏览器默认连接 `http://127.0.0.1:3022/tests/fixtures/ink-spatial.html`，可通过 `SW_INK_QA_URL` 覆盖；Edge 路径可通过 `SW_INK_QA_BROWSER` 覆盖。SSR 与浏览器临时文件均位于 F 盘。[source-hashes.json](source-hashes.json) 记录报价、原生结算、构图样本、参考检查点及审计脚本的源码 SHA。

## 边界

`--recovered` 先实际进入 ℵ₀，核对首次原墨 1 点与研究重置，再显式恢复第五轮归一检查点的普通投资、钱包和账本。此后只有原生生产、有限订单、真实绘图与研究扣款、实际重铸／升阶／归一；没有后续墨水注资。它用于比较既有内容的筹资路径，不能称为自然重开完成时间、平均玩家时长或最优下限。

两条路径采用相同普通经济、研究购买顺序、生成阵族染色和增幅阵投入。加工对照使用未染色六瓣圆花，优化路径从已有双圆、圆花、旋叶、多心与相位样本中有限择优，实际支付加工阵染色。两者的加工投入故意不同；它们是「是否投入加工构筑」的路线对照，严格等墨成本比较另见 `matrix.json`。选择、绘图与切换耗时及长期清洗需求不在回放中，有限候选不代表全局最优。

此前 [增幅阵色契](../../2026-10-10/ink-amplifier/README.md) 的 64 级成熟检查点回放约 3.9 小时，包含增幅阵 100 点炎墨，尚没有后来的加工研究。这是内容量与筹资量级的历史参考；规则、研究数量和策略已经不同，不能与本轮结果作同条件提速率比较。
