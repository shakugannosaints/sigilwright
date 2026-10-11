# 加工阵多阵律试验核验

本目录保存独立提案证据，正式游戏与 WIKI 未接入本轮新阵律。详细设计见 [多阵律构筑试验](../../../design/ink-processing-method-library.md)。

## 查看与导入

- [图集](gallery.html)：10 组构筑，逐步加笔、失败对照和优化候选；可以切换研究批次、定位阵律、单独禁用阵律及比较供料。
- [几何分享码](designs-geometry.txt)、[染色分享码](designs-painted.txt)：原生 `SWDP1.` 阵图库文件夹包，导入当前游戏时按正式规则结算；染色包需实际库存付款。
- [核验数据](results.json)：51 稿原生文档、各色墨量、阵律证据、逐面结算、编辑账单、独立禁用与开放批次。
- [有界候选](search.json)：144 个固定系数、同墨量几何候选与本次前沿。不是全局最优证明。
- 浏览器截图： [复合花印](复合花印.png)、[复杂组合](复杂组合.png)、[优化候选](优化候选.png)、[内切与承接](内切与承接.png)、[共点与多孔](共点与多孔.png)、[窄屏](mobile.png)。

## 复现

在项目根目录执行：

```powershell
node tools/audits/processing-methods.mjs
node tools/audits/processing-curved.mjs --out=F:/temp/codex/sigilwright-processing-methods/curved-regression
npm run typecheck
```

首次核验通过 Vite SSR 注册正式内容，全部文档使用原生绘图、墨迹和分享包接口。需要生成会话内逐稿视图时，向第一条命令追加 `--inline=绝对路径.html`，目标须属于当前会话可写目录；静态模版见 `tools/design/processing-methods.fragment.html`。片段不能当独立站点使用。

开启项目 Vite 服务后，用本机已安装 Edge 核验图集：

```powershell
node tools/audits/verify-processing-methods.mjs http://127.0.0.1:3022
```

若需检查会话内视图，用 Visualize 的 `scripts/render.py` 生成沙箱预览，再把预览文件绝对路径作为上一命令的第三个参数。本轮预览位于 `F:/temp/codex/sigilwright-processing-methods/inline-preview.html`，它是可重新生成的临时文件，不属于长期核验输入。浏览器脚本作用于沙箱内 frame，不使用玩家本地存档。

## 验证内容

原生数值检查覆盖 12 条阵律的独立有效实例、近切／松框／悬空线／开口接触／无导引／径向长轴／没有共同反射轴的定向叶列等反例、已有阵核的类型优先级、两种旋向、实际墨量与计费长度、整图旋转、图元顺序、完整重复描边、直线导引分段、单份工作量分摊、独立禁用、研究批次与 51 稿分享包往返。

旧弧域 134 项回归和类型检查通过。浏览器通过 120 个图集状态、637 项数值／研究批次对照、306 个会话内逐稿状态，无脚本错误或横向溢出；宽度为图集的 1280／360／320 像素，以及明暗两主题下逐稿视图的 780／360／320 像素。本轮数值检查数和每个状态详见 `results.json`、`browser.json`。

未验证正式 Game 生产、研究实付、元素供给压缩、制墨节奏、正式 Worker 性能、一般曲线相似、自交或子阵加工许可。不把原生导入与浏览器显示通过等同于正式游玩流程通过。
