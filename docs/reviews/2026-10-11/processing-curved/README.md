# 加工阵弧域后段续验

独立设计验证，尚未接入正式游戏。设计结论、研究安排与计算边界见 [续验说明](../../../design/ink-processing-curved-validation.md)。首轮圆构图仍保留在 [原型记录](../processing-topology/README.md)。

## 产物与复现

- [构图画廊](gallery.html)：28 稿，按弧叶、弧带、复合弧叶、弧叶界映、边界对应、弧叶调和、成熟家族与反例分组。
- [模型与账单](results.json)：134 项检查、31 步内层旋转、原生墨水编辑账单、平均色漏洞对照、研究许可逐段效果与数学支线筛选。
- [有界搜索](search.json)：243 个弧叶、54 个同心弧带、72 个偏移新月带，共 369 个第六阶段、400 点墨候选。并非全局最优。
- [几何分享码](designs-geometry.txt)、[染色分享码](designs-painted.txt)：25 个非反例原稿，原生 `SWDP1` 格式。染色版导入有实际墨费；当前游戏按正式 v1 规则结算，不会自动开放提案研究或 E／Y。
- [浏览器记录](browser.json)：24 个画廊状态、168 个逐稿明暗主题状态及代表截图。

在项目根目录执行：

```powershell
node tools/audits/processing-curved-explore.mjs
node tools/audits/processing-curved.mjs
pnpm exec vite --host 127.0.0.1 --port 3022 --strictPort
node tools/audits/verify-processing-curved.mjs http://127.0.0.1:3022
pnpm exec tsc --noEmit
```

浏览器脚本使用已安装的 Edge。传入第三个参数可同时检查逐稿预览的独立包装文件；当前保留的 168 个逐稿检查使用了实际生成的内联片段包装。

## 已验证与限制

提案模型位于 `tools/design/processing-curved.ts`，实例位于 `processing-curved-cases.ts`。它重建原生圆弧采样段组成的简单闭合链，读取正式半边面域、物理 RGB、墨量与负载。正式边界索引、研究、类型和结算不变；端点分支和自交链不被猜测为闭合域。

前五阶段保留原提案系数；第六阶段用物理边界染色区间的积分替代每瓣平均 RGB。圆列单色基线等效，条带错位可以被识别。有限弧长对应不等同于完整共形映射。展示坐标保留四位小数，计算与分享码使用原生精度。

弧叶优化已有接近圆列效率的旋纹；圆列内叶保留速度与节墨取舍。当前弧带候选仍较弱；方向覆盖又能被单个较大圆域满足。没有针对图元 ID、预设名字或作品美感评分补倍率。

所有持续产量为供料模型的比较值，不是原生 Game 的完整生产、资金恢复或挂机时间。真实研究价格、不同瓣数、多孔域、一般闭合曲线、无阵核域稿引用及在线计算性能尚未验收。
