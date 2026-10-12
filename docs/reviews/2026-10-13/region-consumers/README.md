# 区域结果消费与交接准备

确认有可减少的工作，并完成了一个小范围优化。剩余生产耗时不全是“非几何”：之前 regionSolveMs 只计 `buildRegions`，区域结果被各条规则消费时的大量点包含查询和高亮收集没有算在其中。SSR CPU 采样指向 `sigil-regions.ts` 的关系处理，Features 构造、覆盖证明、签名／序列化等仍有成本。

## 修改与边界

- `inRegion` 用 WeakMap 缓存只读 Region 外轮廓的包围盒，明显在外的点直接排除；边界、凹形状和孔洞继续走原来的 polygon crossing 判据。没有添加容差、坐标量化或近似包含；不能对同一 Region 原地修改 outer 后复用缓存。派生索引不会进入存档或磁盘缓存。
- 关系高亮按原首次遇到的边／来源顺序逐项加入 Set，避免 `flatMap` 将大量重复项完整物化两遍。高亮顺序和去重、关系顺序、奖励和累乘公式均保留。
- 将原 handoffPreparation 进一步拆出 recognition 与 curveScores；总计仍保留，便于识别实际瓶颈。只增加计时，不调整权威流程或事件。

## 生产入口前后对照

基线 6439eff 的不可变 `persisted-region-final-build`，候选 `region-consumers-final-build`；Edge headless、1280×800、同一玩家存档，SHA256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。两侧各一个无缓存启动、两个保留磁盘缓存后新页面／新 Worker 启动，依次运行，不与构建／测试并行。存档副本和 Date.now 固定，关闭魔宠与自动化，暂停在线循环；每轮清空测试存档数据库，保留各自版本的派生数据库。不是长离线或网络首次加载测试。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 无磁盘缓存的入场准备 | 14.858s | 13.775s |
| 两次缓存入场准备 | 11.655 / 11.567s | 10.428 / 10.222s |
| 两次缓存入场平均 | 11.611s | 10.325s（减少约 11.1%） |
| 无缓存 Worker 收益计算 | 12.196s | 11.230s |
| 其中 buildRegions | 6.918s | 6.830s |
| 两次缓存 Worker 收益计算 | 8.322 / 8.099s | 6.976 / 6.787s |
| 其中 buildRegions | 2.692 / 2.571s | 2.546 / 2.446s |
| 两次缓存 handoffPreparation | 1.811 / 1.753s | 1.782 / 1.766s |
| 入场后产速全部可读 | 1.838 / 2.000 / 1.869s | 1.825 / 1.937 / 1.895s |

区域构建耗时大致接近，收益阶段减少的主要是后续消费等工作。一次真正冷启动的差值约 1.08 秒、7.3%；冷样本只有一个，不能宣称稳定幅度。两轮暖启动的入场减少约 1.29 秒，支持保留这次优化，但改善尚未覆盖主线程挂载，产速交接显示等待也没有明显下降。

六次启动（含跨构建）全部产速、钱包、52 项曲线评分快照及重铸值严格一致，没有页面错误。`browser.json` 保存阶段计时与权威结果 SHA256；原完整测量保留在 `F:/temp/codex/region-consumers-*-browser.json`。SSR before/after 同样严格比较产速／重铸，分别约 23.51→20.95 秒，但首轮 JIT／区域对应耗时有波动，不能把 SSR 约 2.56 秒差值全部归给此次优化。`analysis.json` 保存诊断概要和原 CPU 录制散列，原录制位于 `F:/temp/codex/nonregion-*.json.cpuprofile`。

## 交接前的 1.7 秒是什么

候选三轮实测：命名识别 **111.6～113.1ms**；曲线评分 **1650.9～1670.3ms**。因此反复优化命名识别的收益较小，曲线固定基准更值得研究。

`bestCurveP` 为可用图库项补齐分数，`curveQuality` 用固定容量 80、精度 0.03 的试炼上下文分别分析原图和去曲线图，再求贡献差值。普通生产上下文的容量、精度和经济条件不同，不能直接使用其 total 代替固定基准。现有内存基准按正文／引用复用，但新 Game 的基准从零准备。

下一项值得尝试的是带正文、引用闭包和可用性／上下文验证的固定曲线证明复用。不能直接把 `CurveScoreResult` 长期按其 id／rev 键保存：另一存档可以有相同 ID／rev 而正文不同，现有短期 Worker owner 校验不能替代持久正文校验。本次没有扩大到曲线持久化，避免把已确认的热点与尚未验证的方案混在一起。

## 验证

631 项相关测试通过：605 项区域／加工／参考几何／模拟测试，加上 26 项持久区域缓存／Shell 协议测试。新增凹多边形、孔洞、边界及 ±1e-12 附近点与原判据对照；生产类型检查、构建和包体预算通过，JS gzip 1211.6KiB／预算 2073.5KiB。未跑无关全量套件。

Firefox、实体设备、现代 IndexedDB direct reload、长期离线、真实输入延迟和堆峰值仍未覆盖。此改动约节省一秒，尚不是冷启动的根本解决方案。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/region-consumers-final-build
python -m http.server 5204 --bind 127.0.0.1 --directory F:/temp/codex/region-consumers-final-build
node tools/audits/persisted-region-browser.mjs http://127.0.0.1:5204/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/region-consumers-after-browser.json cold,warm,warm
node tools/audits/cold-geometry-bench.mjs D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/nonregion-after.json
```
