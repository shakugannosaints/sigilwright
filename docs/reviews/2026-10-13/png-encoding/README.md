# 缩略图 PNG 编码移出主线程

保留 SVG 生成、Image 解码及画布绘制，仅把最后的 PNG 编码交给独立 `png` Worker。主线程读取一份新分配的 RGBA 像素并转移其缓冲，Worker 用 OffscreenCanvas 编码，返回 Blob，原有 FileReader 仍生成自包含的 PNG data URL。没有转移几何缓存或原画布，也没有改变笔画、渐变、透明度、重复叠加、尺寸及缓存键。

串行 SVG raster 队列共享一个暖编码 Worker，空闲 30 秒释放；成功／失败后清空事件处理器，不额外保留上一任务的闭包。取消会终止当前编码并拒收旧结果。单份读回缓冲超过 32MiB、缺少 Worker／OffscreenCanvas、加载或编码失败、10 秒超时时，保留原画布并回退原 `toBlob`；执行失败后当前编码器不再反复尝试不支持的通道。32MiB 是输入缓冲边界，不是浏览器／Worker 总内存上限。

改动覆盖 `bitmap.tsx` 的 SVG raster 路径，包括缩略图、嵌套层及使用 `rasterSvg` 的调用者。其他独立画布导出入口没有一起迁移。主线程的 SVG 绘制、像素读取、布局及 React 渲染仍有成本。

## 对照结果

基线 `17c0bec`；同一玩家存档 SHA-256 为 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。完整 App 的不可变生产夹具、安装的 Edge、1280×800，每侧三个独立页面，冻结自动购买／供给／重置，执行相同微小编辑及原生 tick。测试、构建和其他验收没有与 bench 同时运行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 首份收益中位数 | 13.48s | 13.63s |
| 启动长任务累计，三轮 | 5375ms | 5094ms |
| 启动长任务数量 | 15 | 14 |
| 最大启动长任务 | 795ms | 816ms |
| 最大启动帧间隔 | 1233.3ms | 1283.3ms |
| 编辑 P95／最大帧间隔 | 16.8／49.9ms | 16.9／233.2ms |
| 原生 tick P95／最大耗时 | 4.8／15.4ms | 5.2／17.3ms |

六轮最终生产速字符串逐项一致，无页面错误。修改后三轮各有 8 次 PNG 编码请求。首轮主线程 CPU 录制中，`toBlob` 自身采样约 494.7ms，修改后没有该函数样本；新后台请求准备闭包自身采样约 332.8ms，包含像素读取等准备工作，不能把消失的 `toBlob` 样本全部当作消除的开销。这些是累计采样，不是一条长任务，也没有量化整个编码 Worker 的 CPU 或内存峰值。

启动时间逐轮为 13.48／13.53／13.35s 和 9.80／15.08／13.63s，修改后波动较大。编辑最大帧间隔较差，集中于首轮；没有额外长任务记录不足以解释这次长帧。此次不宣称整体启动、编辑或 FPS 改善，只确认 PNG 编码成功移到 Worker，且保留像素一致与回退。约一秒的最大启动卡顿仍未解决。

bench 等待主线程和 PNG Worker 的编码完成并额外安静 2 秒，再进入后续窗口，避免把后台编码遗漏成提前就绪。测量是已打开 App 后替换玩家存档，不含网络下载、IndexedDB、迁移及离线结算，也不是整座图库完成时间。

## 验证

33 项相关测试通过，涵盖编码 Worker 复用／空闲释放、取消与晚到结果、失败后回退、超时、能力缺失、大图边界、共享位图任务、视觉缓存键及渲染约束。最后清理完成事件处理器、抑制已处理的 Worker 加载错误后，另跑 5 项编码回归并通过最终类型、生产构建和体积检查。JS gzip 总量约 1209.3KiB，仍在 2073.5KiB 预算内。

真实 Edge 解码像素验收包括 256 档透明度、渐变和重复叠加，SVG 非缩放笔画，以及嵌套三角形／射线缩略图。正常 Worker、无 OffscreenCanvas、Worker 返回错误、Worker 模块加载失败四种环境下，共 12 组输出与原路径逐通道完全一致；PNG 文件字节不要求相同。首次冷 Worker 的等待比小图原生编码长，不将这项迁移描述为每张图的完成时间更短。

最终不可变生产 App 另验证了按需图库、滚动、筛选、加工阵选择和缺少可见性观察的回退，并记录 PNG 回复。最终源码在三轮对照之后仅补充完成时清空处理器与处理加载错误，单独验证，不重跑三轮时间对照。Firefox 和实体设备尚未实测。

`before.json`／`after.json` 保存删去原始逐帧数组的 bench；`comparison.json` 记录产速一致性、源码／构建／原录制散列及采样范围；`parity.json` 保存像素验收，`app.json` 保存生产 App 验收。临时构建及 CPU 原录制留在 `F:/temp/codex/png-*` 供复查，不入 Git。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/png-audit-build
python -m http.server 5203 --bind 127.0.0.1 --directory F:/temp/codex/png-audit-build
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5203 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/png-audit.json after 3 profile-cold /tests/fixtures/shell-startup.html
# 像素夹具使用 Vite 的隔离测试页面，不写玩家存档。
node tools/audits/png-encoding-browser.mjs http://127.0.0.1:5199 F:/temp/codex/png-parity.json
node tools/audits/library-demand-browser.mjs http://127.0.0.1:5203/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/png-app.json
```
