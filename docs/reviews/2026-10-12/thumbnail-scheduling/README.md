# 缩略图可见性调度与共享任务

基线为 `b3b00da`。原缩略图对所有已挂载预览立即准备位图；完成缓存虽共享，每次 `nestedBitmaps` 的在途去重却只属于自己的调用，所以多个根预览会重复解码、绘制相同嵌套层。串行 raster 队列仍会消化屏幕外请求，并使这些尾部任务落入蓝图显示窗口。

## 实现

`CachedThumb` 用一个共享 IntersectionObserver 观察预览，预取视野附近 64px；同时遵守 DisplayActivity。屏幕外新图只显示轻量占位或已有图像，不构建复杂占位路径，也不开始位图准备。滚入后正常补绘，离开时释放自己的任务。没有观察器时保留原立即准备行为；SSR、显式向量绘图、工坊与按需导出不受可见性限制。

`BitmapJobs` 以原视觉键共享根图和嵌套层的在途 Promise。每位消费者独立释放，最后一位取消时才中止生产者；共享生产者的递归子任务使用它自己的 signal。完成且未取消的图像才进入原有字节预算缓存；旧任务的完成／清理不能污染同键的新任务。线宽补偿、像素尺寸、分辨率量化、深度与循环截断及 PNG data URL 传输保持原实现。

本阶段减少的是重复位图准备，没有合并经济 Worker，也没有采用 OffscreenCanvas 或迁移权威结算。

## 同条件 bench

同一玩家原档，SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`，完整 App、Edge、1280×800、Vite 开发服务。每侧三次独立页面，两侧都启用现有前台缓存准备；布局固定，关闭自动购买／供给／重置，执行六次真实微小编辑和 30 次原生 100ms tick。基准独立运行，不与测试、构建或其他浏览器核验争用 CPU。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 蓝图静置帧间隔 P95 | 166.7ms | 16.8ms |
| 蓝图长任务合计次数／总耗时 | 29／6273ms | 0／0ms |
| 蓝图长任务峰值 | 401ms | 0ms |
| 首次收益就绪中位数 | 34.45s | 29.29s |
| 图像编码安静时点中位数 | 35.12s | 29.41s |
| 连续编辑帧间隔 P95 | 33.4ms | 33.4ms |
| 连续编辑长任务次数／总耗时 | 18／3167ms | 18／3179ms |
| 连续编辑长任务峰值 | 204ms | 223ms |
| 在线帧间隔 P95 | 16.8ms | 16.8ms |
| 原生 tick P95／峰值 | 5.3／26.0ms | 5.4／21.4ms |

三轮优化后的蓝图测量窗口均没有长任务；首次收益就绪中位数缩短约 15%。连续编辑的长任务没有减少，应继续定位后台结果接纳、预估准备与重复分析，不能把本阶段说成编辑卡顿已解决。

所有轮次推进相同 3 秒，最终原生各资源产速字符串逐项完全一致。场景中的前台显示经济查询仍为零，权威在线计算继续存在。原始 `before.json`、`after.json` 与 `comparison.json` 保留逐帧、长任务、tick 分段及一致性证据。

测试只等待图像编码安静两秒，不代表整套阵图库渲染完成；新版本明确推迟屏幕外位图，滚动后的补绘由独立浏览器核验验证。前后仅比较当前页面的交互与冷启动，不把提前生成全部离屏图像当作同等用户需求。开发模式结果不能当作生产 FPS；没有 Firefox 或实体手机验证。

## 验证

33 项相关测试、类型检查与生产构建通过。共享任务测试覆盖单消费者取消、最后消费者取消、同键新旧任务竞态、失败后重试与预先取消。Edge 浏览器核验见 `browser.json`：

- 两个相同嵌套预览只生成两次 PNG（一份嵌套层、一份根缩略图）；隐藏一个消费者不影响另一个。
- 多层共享后代中，取消第一个调用仍允许另一个完成。
- 屏幕外图像延迟，滚入后得到 PNG；引用图稿改变时保留旧图直到新图完成。
- 缺少 IntersectionObserver 的页面能完成全部预览。
- 32×32 纯红 PNG 逐像素 RGBA 验证通过，无浏览器异常或警告。

JS gzip 1204.3KiB，上限 2073.5KiB，较上一阶段增加约 0.5KiB。没有运行全量测试。

```powershell
# 修改前 b3b00da 与修改后分别启动 Vite，两侧使用同一驱动。
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/thumbnail-before.json after 3
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/thumbnail-after.json after 3
node tools/audits/thumbnail-scheduling-browser.mjs http://127.0.0.1:5197 F:/temp/codex/thumbnail-browser.json
pnpm exec vitest run tests/bitmap-jobs.test.ts tests/thumbnail.test.ts tests/nested-scene-cache.test.ts tests/nested-tiles.test.ts tests/processing-overlay.test.tsx
pnpm run manus:build-source
```
