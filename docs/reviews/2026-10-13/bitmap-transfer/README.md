# 缩略图编码避免主线程像素读回

`PngEncoder` 现在优先异步复制原画布为独立 ImageBitmap，并转移给 PNG Worker。在 Worker 内绘制和编码，避免主线程显式 `getImageData` 以及一份 RGBA 数组的传递。原 SVG 生成、Image 解码、原画布绘制、PNG data URL、缓存键和尺寸保持原流程；这并未把全部 SVG 绘制搬到后台。

没有 `createImageBitmap`、复制抛错或拒绝时，使用上一轮的 RGBA 传递。Worker 不可用／失败时仍可用完整原画布执行 `toBlob`。输入尺寸继续按像素数 ×4限制为 32MiB，但它不是位图实际内存或总堆预算。取消／超时会终止旧 Worker；异步复制如果稍后才返回，则关闭这份新位图，不向新任务发消息。成功转移后的位图由 Worker 在编码结束或错误时关闭。

## 测量结果

基线 `6f4f52c`，复用上一轮与该版本匹配的最终不可变生产构建。安装的 Edge、1280×800、原玩家存档 SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`，每侧三个新浏览器页面。冻结自动购买／供给／重置，执行相同微小编辑和原生 tick。bench 与构建、测试及其他浏览器验收分开运行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 首份收益显示中位数 | 13.35s | 13.25s |
| 启动长任务累计，三轮 | 4806ms | 4440ms |
| 启动长任务数量 | 14 | 12 |
| 最大启动长任务 | 626ms | 614ms |
| 最大启动帧间隔 | 1066.7ms | 1000ms |
| 编辑 P95／峰值帧间隔 | 16.9／33.4ms | 16.9／50.0ms |
| 原生 tick P95／峰值耗时 | 3.8／14.0ms | 4.2／15.3ms |

全部六轮产速字符串逐项相同，页面没有错误；每轮均收到 8 份成功 PNG 回复。启动时间各轮为 13.58／13.24／13.35s 和 13.27／13.18／13.25s。首次收益时间只小幅变化，编辑与 tick 没有改善；本轮启动长任务累计有所下降，但最大帧仍约一秒，不能宣称无感或全面更快。

首轮 CPU 采样中，原同步读取准备闭包自身累计约 409.3ms，新版该闭包没有自身样本。浏览器原生 `(program)` 采样反而约 1926.1→2153.8ms；位图复制和 SVG 绘制仍可能有原生开销，不能将消失的 JS 闭包采样直接等同于全部 CPU 收益。这是累计采样，不是某一条最长任务；没有测 GPU、实际位图内存峰值、输入延迟或 Worker 总 CPU。

三轮对照之后，基准脚本增加了异步 `createImageBitmap` 的计数和安静等待。另做一轮相同构建的完成条件检查，见 `wait-check.json`；它不混入上表三轮。原对照的八次请求均收到成功 PNG 回复，但不能把这种观测代替一般性的复制等待。以后测量必须同时等待复制、Worker 编码和主线程兼容编码，避免慢复制尚未发请求时过早判定完成。

场景仍是 App 已打开后替换玩家存档，不包括网络、IndexedDB、迁移及离线结算，也不等待整座历史图库完成。剩余首屏原生绘制、SVG 生成、React 渲染与布局仍需继续定位。

## 验证

15 项相关单元测试通过，包括位图转移、不读回像素、原画布保留、复制拒绝后的 RGBA 回退、发送失败释放、取消后晚到位图关闭、不干扰新任务，以及原有超时和缓存行为。类型、生产构建及体积检查通过，JS gzip 约 1209.4KiB／2073.5KiB。

真实 Edge 下 18 组像素对照完全一致：正常位图路径、没有复制 API、复制拒绝、没有 OffscreenCanvas、Worker 编码错误、模块加载失败，分别检查透明度／渐变／叠加、SVG 非缩放笔画、嵌套射线缩略图。最终生产 App 另验证图库滚动、筛选、加工阵选择及观察 API 回退，并记录 PNG 实际传输方式。Firefox 和实体设备未实测。

`before.json`／`after.json` 保存精简 bench，`comparison.json` 保存源码、产物、原录制散列及采样摘要；`parity.json` 保存像素验收，`app.json` 保存生产 App 验收。临时构建和原录制留在 `F:/temp/codex/bitmap-transfer-*` 供复查，不入 Git。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/bitmap-transfer-build
python -m http.server 5203 --bind 127.0.0.1 --directory F:/temp/codex/bitmap-transfer-build
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5203 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/bitmap-transfer.json after 3 profile-cold /tests/fixtures/shell-startup.html
node tools/audits/library-demand-browser.mjs http://127.0.0.1:5203/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/bitmap-transfer-app.json
# 像素夹具使用独立 Vite 页面。
node tools/audits/png-encoding-browser.mjs http://127.0.0.1:5201 F:/temp/codex/bitmap-transfer-parity.json
```
