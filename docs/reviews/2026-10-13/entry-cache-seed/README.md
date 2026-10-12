# 入场缓存复用

将入场已完成的准备交给新 Shell 显示 Worker，避免从同一存档再次冷算部署法阵。权威状态和生产流仍由原 Game 维护，种子只包含已完成的只读缓存。

`shellCacheSeed` 只读取缓存，几何限于部署图及其引用闭包；生产标量按同一范围筛选，加工和曲线沿用已有有界缓存。Decimal 标量走原 JSON codec，完整几何走 native clone，交点仅 transfer `packPreview` 新分配的缓冲。首次快照、换存档 owner、重试／释放后重建通道可提供种子，正常库存帧不重复打包；同 owner 的编辑沿用 Worker 自身缓存复用。Worker 检查请求上下文，然后由现有 remember API 检查实际正文、引用正文、几何／经济上下文和配方。无种子及失配条目仍正常冷算。来源实际保留的键一并确认，避免把已存在的几何再交回主线程；后续失效／逐出仍可通过原缓存刷新流程补齐。

## 真实入口对照

Edge headless、1280×800，使用玩家提供的 `sigilwright-save-2-1791775687408.txt`，SHA256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。每次创建独立浏览器上下文，经旧 localStorage 存档迁移、真实 `enterPreparedGame()` 和生产 App 入口。刷新存档副本 lastSeen，关闭魔宠和自动化，暂停在线循环，以隔离近期入场和显示准备。未修改玩家存档。前后各两次，依次执行，不与构建／测试并行。

| 指标 | 修改前（两次） | 修改后（两次） |
|---|---:|---:|
| 入场准备 | 14.116 / 13.939 秒 | 14.092 / 13.838 秒 |
| 入场后全部资源产速可读 | 13.822 / 13.859 秒 | 1.856 / 1.527 秒 |
| 入场已交接生产缓存数 | 4 / 4 | 4 / 4 |
| 页面错误 | 0 / 0 | 0 / 0 |

入场后产速显示等待平均从 13.840 秒降至 1.691 秒，约减少 **87.8%**。这不是整个游戏加载时间：首次入场几何准备仍需约 14 秒。第一次测量中，显示 Worker 的收益计算从 12,342.5ms 降至 115.5ms，种子接纳 32.7ms；主线程最大 longtask 从 493ms 变为 504ms，未改善挂载长任务。

原始测量见本目录四份 JSON。基线使用 `F:/temp/codex/bitmap-transfer-after-build`（89b809b，与 8264b95 运行时代码相同）；候选第一次使用 `entry-seed-after-build`，第二次使用最终 `entry-seed-final-build`，中间仅提取相同部署闭包 helper。生产产物和原测量保留在 `F:/temp/codex/entry-seed-*` 便于复核。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/entry-seed-final-build
python -m http.server 5199 --bind 127.0.0.1 --directory F:/temp/codex/entry-seed-final-build
node tools/audits/startup-entry-browser.mjs http://127.0.0.1:5199/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/entry-seed-after-2.json
```

## 验证与边界

69 项相关测试通过：shell-preview、saved-reference-keys、blueprint-preview、analysis-snapshot、ink-processing。新增测试覆盖种子转移不损坏来源、产速／蓝图／重置预估一致、同 rev 换正文拒收、错误上下文回退、正常库存帧不重复种子、重试重建和旧 owner 拒收。既有测试覆盖子阵引用变化、缓存逐出补齐及无 Worker；真实浏览器对照验证了模块 Worker 的种子协议及可转移缓冲。

`pnpm run manus:build-source` 通过类型检查、生产构建和原包体预算：JS gzip 1209.8KiB，预算 2073.5KiB。

未测 Firefox／实体设备、现代 IndexedDB 直接重载、长期离线结算、慢网络、GPU 或堆峰值；两次对照不是统计稳定性结论。种子仍有打包、clone 和接纳成本，不能将收益计算的百毫秒当作 UI 就绪耗时。首次导入／缓存缺失仍有完整精确几何成本，蓝图挂载和布局仍有约半秒长任务，需要另行控制工作量；本次未改变节点挂载机制。
