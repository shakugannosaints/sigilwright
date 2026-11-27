# 连续编辑的缓存交接与主线程解包

基线 `44c20f2` 的首轮连续编辑 CPU 采样定位到 shell JSON 解包：六次微小编辑期间，`unpackShell` 及其子调用约占 819ms。每次完整分析快照返回时，后台都重新打包并发送整批生产、加工、曲线和几何缓存，尽管接收端仍持有大部分有效结果。主线程必须先 JSON 还原这些数据，再进行几何解包与接纳。

## 协议变化

- `knownShellCaches` 读取 live Game 仍有效的缓存键；几何另带具名识别状态。不调用分析或流图求解。相同 state owner 的完整快照请求携带这份清单，后台只打包缺失或语义键／识别状态变化的条目。
- 确认来自接收端的当前缓存存在性，不从“上次发送过”推断。已逐出或接纳失败的条目没有确认，后续快照会重新补发。更改本体、引用闭包、研究／经济上下文会使旧键失效。
- 初次、不同 owner、Worker 重建或显式重试不携带确认，执行完整交接；同 ID／版本但正文不同的存档也必须重新校验。原正文和全部引用正文校验保留，不导入后台钱包、流图或模拟状态。
- 如果确认发出后又逐出权威缓存，前台准备门槛可调用 `refreshCaches`。保留当前显示和暖 Worker，强制完整快照补齐；存在任务／待办定时器时不重复追加补齐。失效和失败仍服从原看门狗、最新任务、owner／key／seq 验证与显式重试。

这不是图稿增量同步，也没有合并 Worker 或迁移权威结算。完整快照仍序列化，真正变化的复杂图稿仍需返回新结果。

## 同条件结果

同一玩家存档 SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`，Edge、1280×800、完整 App、Vite 开发服务。每侧三次独立页面，冻结布局和自动购买／供给／重置，六次真实微小编辑及 30 次原生 100ms tick（每轮 3 秒）。两侧使用同一驱动及前台准备门槛，`profile-edit` 仅在首轮编辑采样。测试、构建及其他浏览器核验与 bench 分开运行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 连续编辑帧间隔 P95 | 33.4ms | 16.8ms |
| 连续编辑帧间隔峰值 | 200.0ms | 49.9ms |
| 连续编辑长任务合计次数／总耗时 | 18／3077ms | 0／0ms |
| 连续编辑长任务峰值 | 206ms | 0ms |
| 蓝图显示帧间隔 P95 | 16.8ms | 16.8ms |
| 蓝图长任务合计 | 0 | 0 |
| 首次收益就绪中位数 | 29.23s | 27.71s |
| 在线帧间隔 P95 | 16.8ms | 16.8ms |
| 原生 tick P95／峰值 | 5.1／24.1ms | 4.5／22.2ms |

三轮优化后的编辑测量窗口均未出现 Long Tasks API 长任务，全部最终原生产速字符串逐项完全一致。显示经济查询仍为零，原生在线计算仍执行。首屏只改善约 1.5 秒，不能宣称冷启动问题已解决；全档逐字或最终钱包一致性不属于此 bench 的记录范围。

`profiles.json` 保留首轮采样摘要、原始 profile SHA-256 与主要栈。包含子调用的采样估计：shell 解包约 819.1→3.1ms；快照序列化约 189.6→327.6ms。解包减少符合协议改动；序列化并未减少，本轮采样反而更高，仍是后续需要计量的成本。接纳阶段优化后未采样到，不能说其实际耗时为零。采样类别相互包含，不能相加或视作精确秒表。

这是开发模式固定场景，包含 React 开发校验开销；没有 Firefox、实体手机或生产构建 FPS 验证。驱动只等待图像编码安静，不等全部离屏缩略图完成；继续沿用上一阶段按需绘制行为。大型图稿的真实更改、全局研究上下文变更和未覆盖的编辑操作不保证具有相同收益。

## 验证

63 项相关测试、类型检查及生产构建通过。覆盖 unchanged 缓存跳过、本体与引用更改、缺失条目补发、未具名识别缓存升级、不同正文且同版本的 owner 替换、Worker 重试、强制补齐时保留显示／暖 Worker及重复请求去重。原加工经济与存档恢复测试保持通过。Edge 原生十种 compute Worker 角色、缺失 Worker／重试和 owner 替换核验通过，见 `browser.json`。JS gzip 1204.5KiB，上限 2073.5KiB。没有运行全量测试。

`before.json`、`after.json`、`comparison.json` 保留逐帧、长任务、原生 tick 分段及产速一致性证据；原始 CPU 录制属于任务临时文件，只保存可复核的采样摘要，避免将大型临时录制加入仓库。

```powershell
# 修改前44c20f2与修改后分别启动Vite；两侧使用当前同一驱动。
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/adoption-before.json after 3 profile-edit
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/adoption-after.json after 3 profile-edit
pnpm exec vitest run tests/shell-preview.test.ts tests/blueprint-preview.test.ts tests/ink-processing.test.ts tests/save-recovery-runtime.test.ts
pnpm run manus:build-source
```
