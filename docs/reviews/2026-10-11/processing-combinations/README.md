# 加工阵复杂组合续验

2026-10-11 独立设计验证，尚未接入正式游戏。结论见 [构筑深度说明](../../../design/ink-processing-combinations-validation.md)：局部改图和视觉方向成立，成熟候选仍集中在双层八瓣家族，尚不能证明深度接近生成阵。

## 产物

- [逐步构图画廊](gallery.html)：46 稿、九组，包含圆叶混编、双环编织、多孔复合、多层环域、异瓣对应和几何配色。支持切换有效供料、查看原生编辑账单。
- [数值与证据](results.json)：535 项检查、134 项前轮回归计数、52 个单色转角对照、各研究阶段许可、原生墨迹和账单、等价几何择优修正、按配方分组的有限候选前沿。
- [有界搜索](search.json)：617 个候选，包含 363 个实际墨迹随几何旋转的双色复合候选。不是全局最优。
- [几何分享码](designs-geometry.txt)、[染色分享码](designs-painted.txt)：全部 46 稿的原生 `SWDP1` 文件夹包，保留欠优化和同效对照。染色版导入有实际墨费；正式游戏仍按现有规则计算，不会自动使用提案 E／Y。
- [浏览器记录](browser.json)：27 个画廊状态、135 个画廊供料状态、276 个逐稿／宽度／明暗主题状态和 1380 个逐稿供料状态，无脚本错误或横向溢出。

展示坐标保留四位小数；计算和分享码使用原生精度。截图中的实际轮廓、墨迹和 RGB 来自同一原稿。总墨量相同不意味着不同颜色有相同制作成本。

## 复现

在项目根目录执行（已安装 Node、Python、Edge）：

```powershell
node tools/audits/processing-curved.mjs --out=F:/temp/codex/sigilwright-processing-combinations/curved-regression
node tools/audits/processing-combinations-explore.mjs
node tools/audits/processing-combinations.mjs
npx vite --host 127.0.0.1 --port 3022 --strictPort
```

保留预览服务，在另一终端执行：

```powershell
node tools/audits/verify-processing-combinations.mjs http://127.0.0.1:3022
npx tsc --noEmit
```

主核验先读取临时回归结果；第一条命令须先执行。探索工具支持 `--phase-only` 或 `--palette-only`，仅在已有搜索文件上更新相应候选。`processing-combinations-probe.mjs --colored-phase` 可查看较粗的有色旋转对照。

主核验传入 `--inline=<绝对片段路径>` 可生成逐稿预览。将该片段用 Visualize 的 `scripts/render.py` 包装为独立预览后，把包装文件的绝对路径作为浏览器核验的第三个参数。本次保留的明暗主题记录验证了实际生成的片段，而非另造的简化截图页面。

## 代码与限制

构图器为 `tools/design/processing-combinations.ts`，逐步实例为 `processing-combinations-cases.ts`；独立提案计算沿用 `processing-curved.ts`，修正了等价几何候选的任意颜色择优。没有修改正式面域、结算、研究、WIKI 或玩家存档。前轮弧域检查使用独立输出目录，不覆盖 [历史图集](../processing-curved/README.md)。

多孔、异瓣和多层构图已做有限对照，仍未覆盖所有可能组合。没有实际工坊支付整条路线、研究价格校准、完整生产节奏或在线计算性能验收。共有面域仍只计一次，原生阵核保持生成阵优先级；一般曲线、自交和无阵核子阵引用需另行设计。
