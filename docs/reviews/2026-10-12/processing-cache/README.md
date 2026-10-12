# 加工倍率缓存与首次 tick 对照

本次解决全局显示解耦后，首个原生 tick 再次同步分析加工阵的问题。基线为 `b47833d`；在原代码上加入同一组分段计时，再进行修改。三轮首个 tick 为 182.2／168.8／162.8ms，其中 `productionFor` 为 179.5／165.9／160.8ms，解锁检查仅 2.1／2.0／1.2ms。方法耗时包含嵌套调用，不能相加。

## 改动与边界

- `Game.processingShape` 缓存实际 E、Y 和警告摘要，最多 64 项；键包含保存版本、引用闭包、经济／几何上下文与配方。因此仅重建 AnalyzeContext 对象或普通钱包增长不再丢失相同加工结果。完整几何和反事实账本仍由工坊／试炼的 `analyzeProcessing` 管理。
- shell 在初次／语义变化回复中交接加工摘要，沿用原稿及全部引用正文校验；不同存档同 ID／版本但正文不同不能接纳。暖库存帧不重复发送摘要；切换后台快照也能复用有效结果。
- 前台准备门槛覆盖自动或有订单的加工设备，即使当前没有元素输入；后续库存变化启动生产时也有有效缓存。预热去重后最多 64 种阵图／配方。超过 64 种时不强制等待全部加工缓存，避免逐出与重复设备访问使存档永久停在准备状态。
- 权威生产规划跳过闲置、锁定和无元素设备的加工分析。蓝图后台用 `productionFor(1e-9, true)` 检查详情，保持实际 E／Y 展示。生产仍按原有压缩、原料分摊、订单上限与离线事件结算，不采用后台钱包或流图。

## 同条件结果

玩家原档 `sigilwright-save-2-1791775687408.txt`，SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。同一台机器、Edge、1280×800、完整 App、Vite 开发服务，每侧三次独立页面。停止自动购买／供给／重置，保留布局；蓝图显示、六次微小图稿编辑、30 次原生 100ms tick（每轮推进 3 秒）。两侧都使用已有前台缓存准备门槛。基准单独运行，不与测试、构建或其他浏览器核验并行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 首个 tick，三轮 | 182.2／168.8／162.8ms | 23.4／22.0／23.6ms |
| 原生 tick 峰值 | 182.2ms | 23.6ms |
| 首个 tick 中的生产规划 | 160.8–179.5ms | 19.3–21.1ms |
| 所有 tick P95 | 5.3ms | 5.8ms |
| 首次资源就绪，中位数 | 34.14s | 34.44s |
| 在线场景帧间隔 P95 | 16.8ms | 16.8ms |
| 蓝图显示帧间隔 P95 | 216.7ms | 399.9ms |
| 蓝图长任务合计次数／耗时 | 38／7376ms | 44／9310ms |
| 蓝图长任务峰值 | 434ms | 433ms |
| 连续编辑帧间隔 P95 | 16.9ms | 33.4ms |
| 连续编辑长任务合计次数／耗时 | 15／2460ms | 18／3160ms |

首次 tick 峰值下降约 87%，三轮改善一致。**这不是整页性能全面改善的结论**：常态 tick P95 未降低，首屏等待未缩短，蓝图和编辑场景的帧间隔及长任务总耗时本轮变差。驱动仅等待 PNG 编码安静两秒，不代表缩略图队列全部结束；延迟抵达的绘图工作仍落入测量窗口，不能据此断言绘图变差的因果，也不能把坏指标省略。下一步应独立计量可见缩略图与后台重复准备，而非扩大权威状态迁移。

三轮最终原生各资源产速字符串逐项完全一致。在线／离线原料钱包、产量和时间的一致性另由相关加工测试验证；整页 bench 未记录最终钱包，不将其说成完整存档逐字一致。没有 Firefox、实体手机或生产构建 FPS 验证。

`before.json`、`after.json` 包含逐帧、长任务、每次 tick 分段计时与产速；`comparison.json` 保留条件、汇总及一致性断言。录制后补充的超 64 种配方防等待保护由测试覆盖；玩家输入只有一种使用加工阵的配方，仍走实测路径。

## 验证与复现

81 项相关测试、类型检查与生产构建通过；包括不同图稿／配方／研究的失效、等价上下文命中、不同存档正文拒绝、后台未供元素预热、闲置详情倍率、在线／离线原料与订单，以及超限缓存边界。Edge 原生十种 compute Worker 角色、缺失 Worker／重试及存档 owner 替换核验通过，见 `browser.json`。JS gzip 1203.8KiB，上限 2073.5KiB；相比上一阶段增加约 1KiB。没有运行全量测试。

```powershell
# 基线 b47833d 与修改后分别启动服务；两侧使用当前同一驱动。
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/processing-before.json after 3
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/processing-after.json after 3
pnpm exec vitest run tests/ink-processing.test.ts tests/ink-production.test.ts tests/shell-preview.test.ts tests/blueprint-preview.test.ts tests/ink-spatial.test.ts tests/save-recovery-runtime.test.ts
pnpm run manus:build-source
```

驱动的 `after` 参数表示使用已有 `prepareOnlineCaches`，本次两侧都必须开启；`before` 参数只用于更早的显示解耦前基线，不能用于本次对照。
