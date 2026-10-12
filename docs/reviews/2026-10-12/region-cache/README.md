# 首次几何分析：区域事实复用

确认存在重复计算，并复用了不同品质／经济分析中的物理区域事实。完整 App 首次收益中位数从 28.66 秒降到 21.75 秒，减少约 6.91 秒／24.1%。收益公式、原生结算与有限引用规则保持原实现。

## 定位与修改

对同一玩家存档隔离记录每次 `analyze`、Features 构建、规则耗时和调用来源，同时录制 CPU 栈。嵌套子阵的包含耗时会重复包含后代，因此另记 selfMs，不能把各层耗时直接相加。

瓶颈主要是 `regionGeometry → buildRegions → buildRelations → covered`：描边对应与内部墨迹检查。叶阵 `d895` 在固定品质几何与 `localSubLoad` 生产经济解算中都构建相同区域；单轮 SSR 诊断中这两次分别约 10.51 秒和 10.16 秒。两种分析还存在铭文、子阵效率和负载语义差异，不能直接共用整份分析。

`regionGeometry` 原先只有按 Features 对象的 WeakMap，同图在另一 Features 中仍会重算。新增跨 Features 的物理缓存：

- key 包含完整实际边界、来源／别名、有效源图元正文及已证明反射轴，保留实际浮点坐标，不以 ID／rev 或量化边界推断等价。
- 只复用边、区域及关系；阵核奖励、品质和 Decimal 经济继续各自结算。付费颜色仍通过各自 `paintDoc` 挂接，区域消费者须只读使用。
- 最多 64 条、32MiB JSON 文本计量预算；单项超预算不保留。这不是实际堆内存上限，也不是所有 Worker 合计内存上限。
- 普通 LRU 试验中，`d895` 的 4.84MB 计量条目在经济分析前被较大而便宜的条目逐出，第二次十秒计算仍发生。因此按重算耗时／大小选择逐出项，等成本保留 LRU 次序，不扩大预算。

最终诊断中 `d895` 的经济阶段区域查询约 4.06ms，后续查询约 0.002ms；首次证明仍约 10.19 秒。物理缓存记录 22 次复用、26 次构建。完整分析仍为 93 次，因为独立品质、经济与引用深度语义没有合并。

单轮隔离 SSR 收益准备 34.92→21.87 秒，重铸查询约 2.28→2.30 秒，产速及重铸收益字符串完全相同。此录制带规则计时、调用栈和 CPU 采样；绝对时间不等于浏览器耗时，不能据此声称所有场景都有相同比例提速。

## 完整 App 对照及限制

基线 `5dfb162`。为排除时间漂移，另采修改前的三轮基线；通过 Vite 的只读 transform 提供该提交的原始 `regions.ts`，其余运行文件相同，验证服务返回的模块确实不含 physicalCache。未回滚工作区文件。

同一存档 SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`，Edge、1280×800、完整 App、开发服务，每侧三次独立页面。冻结自动购买／供给／重置与布局，六次微小真实编辑、30 次原生 100ms tick。SSR 诊断、测试、构建及其他浏览器核验均与 bench 分开运行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 首次收益中位数 | 28.66s | 21.75s |
| 首次收益三轮 | 29.17／28.66／28.45s | 24.72／21.36／21.75s |
| 蓝图帧间隔 P95 | 16.8ms | 16.8ms |
| 蓝图窗口长任务 | 0 | 5 次／311ms，最大 77ms |
| 编辑帧间隔 P95 | 16.9ms | 33.2ms |
| 编辑窗口长任务 | 0 | 0 |
| 在线帧间隔 P95 | 16.8ms | 16.8ms |
| 原生 tick P95／峰值 | 6.4／23.0ms | 5.5／25.3ms |

三轮最终原生产速逐项完全相同，无页面错误；不等于全存档或最终钱包逐字一致。收益提前显示后，后续结果交接仍可能落入蓝图采样窗，启动阶段没有消除主线程阻塞。

编辑的三轮 P95 分别约 17.0／33.3／33.3ms，额外一次同条件主线程采样回到约 17.0ms。采样主要落在快照 serialize、React 开发渲染和浏览器 measure，未发现本次区域事实重算占用编辑主线程。仍不能排除交互回退；本轮仅确认冷启动改善，不宣称编辑性能不变或全面提速。完整快照序列化与结果交接仍待优化，候选原始三轮保留，不用额外较好的单轮替换。

这是开发模式、固定存档和小幅编辑测量；尚未验证 Firefox、实体手机、低内存设备或生产构建 FPS。物理缓存每个 JS realm 独立，可能增加保留内存，未测实际进程堆峰值。

## 验证与证据

624 项相关测试通过，包含原几何参考、加工区域／付费颜色、固定品质及经济引用、缓存更新与 shell 协议。新增检查覆盖独立经济上下文共用物理事实、低于量化容差的坐标变更、同 ID 新正文、来源更名、精度门槛、描边别名、实际反射轴和颜色隔离。类型检查、生产构建通过，JS gzip 约 1206KiB，预算 2073.5KiB。Edge 原生十种 Worker、失效重试及 owner 替换核验通过。没有运行全量测试。

`analysis.json` 保存每次分析的上下文、包含／独占耗时和最慢五项规则；`profiles.json` 保存原始 CPU 录制 SHA-256 与采样摘要，包含类别不能相加。`before.json`、`after.json`、`extra-run.json` 保留完整 App 的逐帧、任务、原生 tick 与产速；`comparison.json` 记录源码 SHA-256 和一致性；`browser.json` 为原生 Worker 验收。大型原始 CPU 录制仅作任务临时文件。

```powershell
node tools/audits/cold-geometry-bench.mjs D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/geometry-after.json
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/geometry-app-after.json after 3
pnpm exec vitest run tests/region-cache.test.ts tests/ink-processing.test.ts tests/geometry-parity.test.ts tests/reference-geometry.test.ts tests/sub-economic-program.test.ts tests/sub-interaction-economy.test.ts tests/sub-recompute-cache.test.ts tests/shell-preview.test.ts
pnpm run manus:build-source
```
