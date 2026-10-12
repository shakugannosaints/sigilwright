# 图库按可见范围准备

减少了启动后无用的后台分析，没有消除主线程的首屏长帧。共享图库队列现在接受各观看者需要的图稿 ID；蓝图默认只准备可见行及上下各 100px 的预取范围，制墨卡片只请求已选加工阵。打开加工阵选择器时才请求完整候选库。类型、元素筛选和收益排序请求当前文件夹内的完整候选集，并显示更新状态，避免把尚未分析的作品描述为没有匹配结果。

作用范围相加、重复 ID 去重；明确选择的 ID 优先于全库请求。可见范围变更时，若正在计算的批次已没有需要的图稿，或新的显式请求排在无关批次之后，会终止旧 Worker 并优先准备新范围。已完成 compact 条目仍可复用，取消后的旧消息通过原 seq／owner 检查拒收。无 IntersectionObserver 时回退为完整列表请求；无 Worker 时保留原有分项回退。全库筛选依然可能需要等待极慢的历史图稿。

## 对照结果

基线 `58a7004`，原玩家存档 SHA-256：`61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。已安装 Edge，1280×800，完整 App 的不可变生产构建，每侧三轮。冻结自动购买、供给和重置，保留原生 tick 与相同微小编辑。测量时没有并行运行构建、测试或其他浏览器验收。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 图库请求批次，每轮 | 4 | 2 |
| 首份收益显示中位数 | 13.17s | 13.10s |
| 启动长任务累计，三轮 | 5277ms | 5231ms |
| 启动最长帧间隔 | 1100ms | 1250ms |
| 编辑帧间隔 P95／峰值 | 16.9／33.5ms | 16.9／83.4ms |
| 原生 tick P95／峰值 | 4.9／14.1ms | 4.7／15.6ms |

所有六轮最终生产速字符串逐项相同，无页面错误。此次没有证据支持首屏速度或最长卡顿改善，也不能据此宣称编辑变快；收益是减少不必要的图稿请求，并在玩家改变需要的范围时取消无关分析。没有测后台 CPU 累计、功耗或堆峰值，批次减少不能直接换算为 CPU 降幅。

独立生产 App 验收中，首屏只请求 `d2、d6、d7、d15、d25` 五个可见图稿及已选加工阵 `d338`。这六份摘要与全新图库 Worker 的结果逐字段相同；剩余 51 项未准备 ID 明列于 `browser.json`。昂贵历史图 `d387` 没有被启动请求。该未准备集合是按需范围之外的图稿，不代表全部存在分析故障。

## 验证和边界

49 项相关单元测试通过，涵盖共享生命周期、范围合并、空租约、优先级、取消与晚到结果、同键换 owner、超时重试、无 Worker、快照续批、查询排序及加工经济。类型检查、生产构建和体积检查通过。原生 Edge 的十种 Worker 通道以及蓝图读取、换存档、无 Worker／重试验收保持通过。

生产 App 验收还检查：滚动补算、较小窗口与放大字体、完整类型筛选、首次聚焦加工阵选择器后补齐选项并成功配置、缺少 IntersectionObserver 的回退。小型图稿夹具使用真实 Game 和 Worker；没有用实际整库分析作为滚动验收前置。

bench 与第一轮原生验收之后，补充了筛选未完成提示及选择器内的焦点保持，避免点击重试按钮时被 blur 提前移除。最终源码另做生产构建与完整按需浏览器验收，没有为这两处展示变更重跑三轮时间对照。源码、测量产物及最终产物散列见 `comparison.json`。

冷场景仍是 App 打开后替换玩家存档，不含网络下载、IndexedDB 读取、迁移及离线结算；也没有验证 Firefox 或实体设备。首屏 SVG、缩略图编码和浏览器渲染仍值得下一步单独处理，当前约一秒的长帧尚未解决。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/library-demand-build
python -m http.server 5203 --bind 127.0.0.1 --directory F:/temp/codex/library-demand-build
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5203 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/library-demand-bench.json after 3 profile-cold /tests/fixtures/shell-startup.html
node tools/audits/library-demand-browser.mjs http://127.0.0.1:5203/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/library-demand-browser.json
```

`before.json`／`after.json` 保留逐轮时间、长任务与最终产速，省去原始逐帧数组；`comparison.json` 记录原始 bench／CPU 录制散列。`native.json` 保留独立原生通道验收。临时构建和原始录制不入 Git。
