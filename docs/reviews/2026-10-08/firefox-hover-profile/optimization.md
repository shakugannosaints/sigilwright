# 悬停绘制的通用优化

已实现同视角画布复用，并去掉工坊高亮路径的 SVG 模糊阴影。优化适用于所有浏览器，未按浏览器名称分支。它减少了已确认存在的重复资源分配和绘制操作，尚不能宣称解决玩家 Zen 录制中的约 695 ms 呈现等待。

## 修改与约束

`TiledNested.tsx` 之前每次新绘图计划都创建完整画布，并通过 `drawImage(old.canvas)` 复制整张旧画面。同一法阵在查看不同加成时也走这条路径。现在视角、尺寸和 DPR 相同的更新直接清除／覆盖原画布中的到达瓦片；镜头改变时保留原来的旧帧变换与逐块替换方式。复用帧保持已发布状态，取消或绘图错误不能释放可见画布。Worker 取消协议、像素预算和卸载释放不变。

`studio.css` 去掉 `.shape-hi` 的 `drop-shadow`。高亮的原有颜色、1.6 px 线宽、透明度、无关图元淡化和交点圈保持，仍能对应右栏的具体加成。此处只减少工坊 SVG 的装饰滤镜，没有修改共享外观参数或缩略图缓存协议。

两项优化均不改变图元数量、几何、解算、收益、存档或悬停说明，也不减少应有的绘图请求。当前悬停仍需要 Worker 绘制最新的淡化／高亮计划；本次没有将全场景重绘成本消除。

## 对照结果

基线为 `17d2614` 的绘图源码，使用同一夹具、浏览器、视口和操作序列，在修改前后分别测量。数据见 [基线](optimization-baseline.json) 与 [优化后](optimization-result.json)。

| 操作范围 | 优化前 | 优化后 |
| --- | --- | --- |
| 六次同视角悬停更新所新增的完整画布 | 6 | 0 |
| 同上，整帧旧画面复制 | 6 | 0 |
| 完整序列：初始、六次更新、半途替换、镜头变化、尺寸／DPR 变化 | 11 次画布分配，10 次复制 | 3 次画布分配，2 次复制 |
| 完整序列中被复制的源像素 | 3,072,000 | 614,400 |
| 各完成帧对独立新画布绘制的像素差异 | 0 | 0 |
| 离开页面后，测试画布像素缓冲全部释放 | 是 | 是 |

真实 Studio 夹具含三角形、外接圆及 96 条辅助线。实际鼠标进入／离开三角阵核、外接、同心回响、独室、流线、旋转对称六行，提示窗正常，直接高亮仍为 1.6 px；优化后六行均复用同一画布，计算样式中的滤镜为 `none`。主线程解析计数维持 3，编辑订阅渲染计数维持 4，几何 Worker 请求保持不变，画布外壳与分析栏没有替换，也没有运行时异常。

两次测量的绘图 Worker 请求都从 2 增至 14；这是六次进入和六次离开的正常绘图，不能用总 Worker 消息数当作几何重算计数。夹具新增 `paintJobs` / `paintCancels` 区分这些请求。

像素对照使用已安装的 Edge、headless、`--disable-gpu`，这是确定性软件绘制核验。默认硬件绘图基线的原始 RGBA 读取对照存在差异，因此该像素测试不承担硬件合成性能验收；没有测量或宣称 Firefox 帧耗时的改善比例。实际玩家仍需对同一法阵补录 Graphics 后台线程，以验证停帧是否改善。

## 检查与复跑

- `pnpm exec vitest run tests/studio-paint.test.ts tests/nested-tiles.test.ts tests/render.test.ts tests/glossary.test.tsx tests/tip-transit.test.ts`：37 项通过、1 项跳过、1 项已有失败。失败为 `glossary.test.tsx` 的文案正向表达检查，当前锚定词条含“内部图形不作为母阵的锚定支承”；相关词条、翻译和测试与 HEAD 一致，本次未修改。
- `pnpm run manus:build-source`：类型检查、生产构建和体积检查通过。
- 浏览器夹具：完整像素／取消／缩放／DPR／释放序列，以及真实六行悬停核验通过。没有运行全量测试或安装 Firefox。

启动 Vite 后复跑（使用现有 Node、Playwright 依赖与已安装的 Edge）：

```powershell
# 浏览器临时文件也保存在本机任务临时目录。
New-Item -ItemType Directory -Path 'F:/temp/codex/sigilwright-hover-optimization-20261008' -Force
$env:TEMP = 'F:/temp/codex/sigilwright-hover-optimization-20261008'
$env:TMP = $env:TEMP
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5187 --strictPort
# 另一个终端执行：
node docs/reviews/2026-10-08/firefox-hover-profile/browser-check.mjs optimized 5187
```

`tests/fixtures/tiled-repaint.html` 的“验证重绘”按钮可独立执行第一部分；`tests/fixtures/analysis-hover.html` 提供真实条目的人工检查。夹具使用独立测试场景和内存存储，不操作玩家存档。
