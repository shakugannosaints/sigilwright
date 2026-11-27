# 加工阵实现与验收

已接入染墨器、混合器和原工坊。“加工阵研习”位于阵律典的“无穷”研究子页，以已开放的炎墨为前置，实际报价为魔力 1e40、灵感 1e43、原墨 5。设计规则与后续限制见 [加工阵设计](../../../design/ink-processing-v1.md)。

## 数值和支付

[results.json](results.json) 包含 23 组真实墨账单、正式保存、60 秒成品结算和存读档核验。普通经济使用第五轮归一前的成熟投资，原生毕业生成阵、增幅阵、分流和融合继续计算；普通钱包与墨库存预置充足，不测筹资等待。

同样的炎元素输入约 1.4643e273/s、相同 100 点墨、未升级制墨效率：

| 案例 | 加工效率 | 有库存时产速，点/min |
| --- | ---: | ---: |
| 自带加工 | ×1 | 5.82 |
| 直通 | ×2.939 | 17.10 |
| 盘绕 | ×0.976 | 5.68 |
| 均衡并联 | ×5.000 | 29.09 |
| 并联但集中染色 | ×1.138 | 6.62 |
| 并联加未染捷径 | ×3.861 | 22.46 |
| 分区混合 | ×3.660 | 21.25 汽墨 |
| 末端才合流 | ×0 | 0 |

20／50 点案例按真实铺墨能力缩短覆盖，仍实际支付全部墨量。完整毕业同心增幅阵超预算，明确返回零能力；该案例验证超限处理，不证明它是低效率构图。毕业炎基础子阵的合法 100 点染法为 ×3.996。两者与更简洁的工作网络一起记录，避免把几何品质或毕业身份直接当加工效率。

原墨库存为零时，均衡并联的加工能力仍为 29.09/min，但实际产速为原墨供给的 5.82/min。全部墨律研究预算现在为 2462 点，增加的 5 点对应新研习；其他价格与原墨压缩未改。表中不是玩家通关耗时，也不是已证明的最优产能。

## 图形与实际操作

内存隔离夹具 `tests/fixtures/ink-processing.html` 不读取或覆盖玩家存档。顶部八个案例按钮同步切换工坊阵图及真实装置引用；“实际生产”进入原蓝图。可编辑草稿并正常保存，刷新重建试验。

[browser.json](browser.json) 记录 18 项实际浏览器检查：八种构图的设备容量、工作路径定位、免费草稿与正式扣墨、中英 150% 字体分析滚动、装置选择与自带加工恢复、双击装置打开对应加工预览、中英 WIKI 公式、手机抽屉底部，以及实际鼠标绘图吸附固定接口。浏览器错误为零。

- [并联预览](parallel-zh.png)、[分区混合预览](mixer-zh.png)：固定接口、工作流向与沿程处理颜色。
- [中文 150%](analysis-zh-CN-150.png)、[英文 150%](analysis-en-US-150.png)：面板可滚动，无横向截断。
- [蓝图装置](blueprint-en-US-150.png)：阵图选择、加工效率、处理能力及实际产速。
- [手机英文 150%](mobile-en-US-150.png)：短抽屉采用整页滚动，底部说明和 WIKI 按钮可达。
- [中文 WIKI](wiki-zh-CN-150.png)、[英文 WIKI](wiki-en-US-150.png)：统一术语，公式参数与计算模块一致。

## 复现与覆盖

```powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3017 --strictPort
node tools/audits/ink-processing.mjs
node tools/audits/verify-ink-processing.mjs
node node_modules/vitest/vitest.mjs run tests/ink-processing.test.ts tests/ink-production.test.ts tests/ink-research-costs.test.ts tests/wiki-reference.test.ts tests/ink-amplifier.test.ts tests/ink-world.test.ts tests/save.test.ts tests/economy-v3-supply.test.ts tests/economic-preview-cache.test.ts tests/economic-preview-lifecycle.test.ts tests/cheats.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

浏览器入口可用 `SW_PROCESSING_QA_URL` 覆盖。SSR 和浏览器临时文件使用 F 盘独立目录，避免修改其他开发服务的缓存。

11 个相关测试文件共 100 项通过，类型检查通过。覆盖绘制顺序、重合与部分重合、圆通道、分段不增加导流、未工作区域、混色、研究入口、未解算暂停、删除后装置保留、同源拆分、微量元素、真实材料、有限订单及离线耗尽。未运行全量测试或完整打包；没有把预置成熟经济的验收称作自然重开流程。

首版只读取本层，并有明确路径、交点及接触片段预算。数值记录使用确定性接触网格近似；大型嵌套加工、可移动接口、交叉隔离及完整阶段节奏仍待后续讨论。
