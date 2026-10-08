# Firefox / Zen 悬停卡顿录制分析

这份录制确认了游戏页面在等待先前绘制交易完成时跳过刷新，优化方向应优先检查工坊悬停高亮触发的绘制和 WebRender 场景构建。它没有证实悬停会持续重算法阵，也不足以把具体原因定为 SVG 阴影或显卡驱动。第 5–6 秒的缩略图阻塞是另一个已确认的问题，应单独处理。

本次交付为离线分析、摘要和可复跑脚本，没有修改游戏行为；没有安装 Firefox，没有上传玩家录制。

随后按用户要求实施了减少画布复制与移除高亮滤镜的通用优化，实测与验收边界见 [优化与验证](optimization.md)。下文保留原始录制的诊断。

## 录制与范围

- 输入：`D:/downloads/Zen 2026-10-08 21.41 profile.json.gz`。
- SHA-256：`302f85a694d5ec1b388158262e1690f0e792721600895e7b60fdbee042cdd1ee`。
- gzip 3,427,857 字节，解压 JSON 22,136,821 字节；processed profile v75，1 ms 采样，时长 25,064.59 ms。
- 浏览器为 Linux x86_64 上的 Zen，Gecko `rv:157.0`；CPU 为 Ryzen 7 5700X。与此前 Windows / Edge 或 Chrome 的删除射线报告不能视为同一次问题复现。
- 用户补充：主要在工坊编辑时，鼠标悬停在右侧查看具体加成。
- 游戏页是 active tab 56，内容进程 PID 29525，thread index 4，innerWindowID 115964116993。thread index 8 的另一内容进程以及浏览器主进程单独统计，不能把它们的长任务归因到游戏。
- 文件未包含可用截图、源码正文或 sourcemap，网址被替换为 `https://<URL>`。图片 URL 也只保留 1024 字符，无法还原完整法阵。保留的函数名、行列和 DOM API 栈仍可用于确定执行路径，不能确认当时部署版本的精确源码映射。

下列时间均从 `meta.profilingStartTime` 起算；14.05 秒之后单列为后半段悬停观察区间，属于人工划分，不能当作录制自动标记的用户动作边界。

## 悬停时最明显的绘制等待

| 证据 | 区间或数值 | 解释 |
| --- | --- | --- |
| `CONTENT_FRAME_TIME` | 15,828.07 → 16,523.35 ms，695.28 ms | 内容交易到呈现的耗时，包含排队；不是某个 JS 函数运行了 695 ms |
| 同起点的 `CONTENT_FULL_PAINT_TIME` | 679.50 ms | 大部分延迟发生在场景构建完成回报之前，最终呈现再约 15.78 ms |
| 游戏页 `RefreshDriverTick waiting for paint` | 上述区间 50 次 | 游戏刷新被未完成的先前绘制交易阻止 |
| 游戏主线程 | 上述区间约 89.78% 采样为 Idle，CPU 68.55 ms | 延迟期间没有占满主线程的长期计算 |
| 同区间采样事件等待最大值 | 11.25 ms | 只能作为事件等待指标，不能替代帧呈现延迟 |
| 后半段 14.05 秒到结束 | 319 次等待绘制；主线程约 93.03% Idle | 问题不限于一个偶然慢回调 |
| `pointermove` 处理 | 全片 699 次，单次最大 3.75 ms | 事件处理自身的工作量较小 |
| 主线程 GC / CC 暂停条目 | 全片最大 7.24 ms，总计 52.88 ms | 这些暂停不能解释此处约 0.7 秒的绘制等待 |

`CONTENT_*` 来自浏览器合成进程，标记本身不包含页面 ID。这里用它确定最长呈现等待的时间窗口，再与游戏页独立的刷新等待标记和线程采样对照；不能仅凭合成进程的这条标记，将全部耗时归给游戏的某个图元或函数。

Mozilla 的刷新驱动在 `IsWaitingForPaint()` 为真时发出该标记并直接跳过本次 tick，等待此前交易完成；因此“主线程空闲”与“界面仍然卡住”可以同时成立。[刷新驱动实现](https://github.com/mozilla/gecko-dev/blob/master/layout/base/nsRefreshDriver.cpp)。

`CONTENT_FULL_PAINT_TIME` 从交易开始量到 `SceneBuiltNotification` 的完成回报，包含场景构建和排队；不能将全部时间记到 GPU 执行或一个 C++ 调用上。[WebRender 标记实现](https://github.com/mozilla/gecko-dev/blob/master/gfx/layers/wr/WebRenderBridgeParent.cpp)。

录制只包含 GeckoMain、Renderer、CanvasRenderer、Compositor 和三条 DOM Worker 的样本，没有 `WRSceneBuilder`、`WRRenderBackend` 或 SVG blob 栅格化工作线程。Renderer 在该区间仅约 64.46 ms CPU，CanvasRenderer 约 6.86 ms，Compositor 约 8.72 ms，不能由这些已有线程还原后台为什么等了约 680 ms。调用栈包含 NVIDIA EGL 库，但这是环境证据，不能据此判定驱动故障。

## 对应的项目路径与优化顺序

当前源码中，`AnalysisPanel.tsx` 的 `Line` 在进入／离开加成行时更新 `focusRule`。`StudioCanvas.tsx` 据此提取图元和交点高亮，并淡化未相关图元；少量直接 SVG 高亮使用 `.shape-hi` 的 `drop-shadow`，大图的 `StudioPaint` 也会因 emphasis / dim 变化提交新的绘图计划。悬停因此不只是打开文本浮窗，还会改变法阵绘制。

`Tip.tsx` 的提示窗定位和离开逻辑有 `offsetWidth / offsetHeight / getBoundingClientRect`；录制中 `on/<`、`onPointerLeave`、布局刷新栈与此结构相符，耗时为少量毫秒。`.tip` 自身没有 `backdrop-filter`，不能未经核验就把问题解释为“提示窗毛玻璃过重”。

现有 `useEditorState()` 已排除高亮字段；此前 [分析行悬停检查](../../2026-10-02/analysis-hover.md) 验证过悬停不重复启动解析。该历史检查不覆盖此次 Zen 的后台渲染，不能代替本录制的验收。

建议按可验证的单变量顺序推进：

1. 对同一个复杂法阵和同一批加成行，比较保留高亮线宽／颜色、去掉 SVG `drop-shadow` 时的绘制等待。若有效，再落实低成本的高亮表现；当前只是一项候选原因。
2. 比较悬停高亮与基础法阵分层绘制的方案，减少每次悬停对整个基础场景的重建。必须保留具体高亮图元、交点和说明，不能通过取消悬停反馈或减少图元规避问题。
3. 检查每次 focusRule 切换产生的计划、绘制交易数量及提示窗定位次数。提示框处理回调目前不是录制中最重的阶段。
4. 在发布版本与录制精确法阵上验收，指标包括长帧、`waiting for paint` 次数和场景构建耗时；Chrome / Edge 上的结果只能做功能和一般成本验证，不能宣称修复 Zen / Firefox 的后台等待。

## 独立的缩略图阻塞

游戏主线程的四条 `MainThreadLongTask` 全部集中在前半段：

| 起点 ms | 终点 ms | 耗时 ms | 主要路径 |
| --- | --- | --- | --- |
| 5,182.23 | 5,266.03 | 83.80 | Worker message 后的 React 更新与布局 |
| 5,343.62 | 5,409.50 | 65.88 | Paint → SVG Image drawing（89×89） |
| 5,534.54 | 5,610.89 | 76.36 | image load → Qm → `HTMLCanvasElement.toDataURL` |
| 5,647.72 | 5,716.34 | 68.62 | image load → Qm → `HTMLCanvasElement.toDataURL` |

`Qm` 位于脱敏 source index 96、11:723322，共 297 个包含该 JS 帧的采样；其中 288 个含 `HTMLCanvasElement.toDataURL`，281 个停在系统等待。两次长任务对应 CanvasRenderer 同期约 73.26 / 66.02 ms CPU。这是同步读取绘制结果时等待 Canvas 渲染的证据，不能把 Qm 的包含时间全部当成 JS 计算成本。

项目 `src/ui/sigil/bitmap.tsx` 的 `drawRaster()` 正是 DOMParser → SVG image → drawImage → toDataURL 的路径；`CachedThumb` 同时会先显示一个 SVG 占位图。该结构可解释加载阶段的 SVG 绘制与同步读取。相关采样在约 6.17 秒结束，不能用它替代后半段悬停问题的定位。

优化这条独立路径时也不能仅把 `toDataURL` 换成 `toBlob` 就宣称消除了等待：Mozilla 的 `ToBlob()` 在异步编码之前仍同步调用 `GetImageBuffer()`。应分别测量 SVG 绘制／像素读取和 PNG 编码，并优先复用已有 Worker 绘图。[Canvas 实现](https://github.com/mozilla/gecko-dev/blob/master/dom/canvas/CanvasRenderingContextHelper.cpp)。

## 如需补录

使用 Graphics 预设，线程过滤项包含 `SceneBuilder`、`RenderBackend`、`WrWorker`（实际线程名可能带 WR 前缀），同时补入 `DOM Worker`。这些后台线程可区分场景构建、SVG 栅格化和帧构建；当前录制的线程过滤只包含 GeckoMain、Compositor、Renderer、DOM Worker。[Mozilla 预设定义](https://github.com/mozilla/gecko-dev/blob/master/devtools/shared/performance-new/prefs-presets.sys.mjs)，[渲染流程说明](https://firefox-source-docs.mozilla.org/gfx/RenderingOverview.html)。

录制已经打开目标法阵后的右栏悬停，减少页面加载干扰；保留浏览器版本、具体法阵分享码与所悬停条目。当前分析不要求开发机安装 Firefox，仍可离线分析补录文件。

## 复跑与验证

```powershell
node docs/reviews/2026-10-08/firefox-hover-profile/summarize.mjs 'D:/downloads/Zen 2026-10-08 21.41 profile.json.gz' 4 'F:/temp/codex/zen-profile-summary.json'
```

脚本只读原始录制，在本机生成摘要，窗口边界针对本次记录。`summary.json` 不包含原始 URL、截图、玩家存档或完整图片数据。

解析遵守 shared tables 的 frame / func flags、`prefixOffset` 和 marker phase，避免把无效列值当成来源或结束时间。样本数量与各分类之和、全部九条线程 CPU / 事件等待、四条长任务、695.28 ms 内容帧及其 50 次等待，均与独立分析脚本核对通过。CPU 单位按原录制 `threadCPUDelta: ns` 转换；采样事件等待值与 JS 包含样本均不作为函数精确 CPU 时间。[Profiler 格式定义](https://github.com/firefox-devtools/profiler/blob/main/src/types/profile.ts)。

仅新增分析产物，未运行游戏全量测试或重新构建，也未声称 Firefox 运行验收通过。
