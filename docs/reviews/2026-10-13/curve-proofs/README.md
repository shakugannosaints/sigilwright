# 固定曲线品质证明的持久复用

继续检查后，确认新建入场 Worker 会重新准备固定曲线基准。新增受正文与上下文验证的持久证明，已有缓存时交接前曲线评分从 **1.679／1.701 秒降为 3.6／4.1ms**；真实入场平均 **10.422→8.867 秒**，减少约 14.9%。真正首次冷准备仍约 14 秒，此改进主要影响重复打开。

## 计算与接纳边界

原算法保持不变：`curveQuality` 在固定容量 80、精度 0.03 的试炼上下文分别分析原图和去曲线图，以贡献差值与占比判断资格。不能拿普通生产 total 替代，也不能仅把 id／rev 标量键写进持久缓存。

`CurveProofCacheEntry` 包含 id、当前曲线键、实际原图正文、全部引用正文、保守的经济／几何上下文、q 和完整 quality。只导出实际完成的、有直接曲线图元的有限品质基准；无曲线的廉价零分路径继续按原算法补齐。此玩家存档可保存 22 项证明，完整评分仍为 52 项。

`rememberCurveProof` 先检查上下文、设计可用性、实际原图及引用正文，再调用原 `rememberCurveScore` 检查 revision key、有限非负数和 q／eligible／contribution 一致性。来源导出也检查计算时的上下文和不可变正文身份签名，防止来源端同 rev 替换引用后，将旧品质标成新正文结果。身份池为 WeakMap，证明元数据只有数字签名，不持有旧 state／正文；跨 Worker／存档接纳依然比较实际内容。正文原地修改须沿用现有 rev／invalidate 契约。

证明在首次模拟请求构造 Game 后、真实推进前接纳，避免离线或在线权威观察者重新冷算；主线程状态、钱包、事件和 tick 不从展示 DTO 替代。只有证明存在且完整有效时才跳过相同固定基准。研究、上下文或正文失配会保守地重算；并未试图最大化跨投资阶段命中。

## 存储与回退

仍用独立派生数据库 `sigilwright.geometry-cache.v1`，物理事实在 `physical`、曲线在 `curves`，分别存一个记录，分别进行 Worker hashed URL 版本和 SHA-256 完整性校验。曲线最多 256 项、2MiB UTF-16 文本预算；原物理预算 32MiB 不变，二者总预算上限为 34MiB 文本计量，不等于实际堆峰值。版本、文本损坏、无法读取／写入、事务失败／超时均只丢失优化，不阻止正常计算。

读取和写入通过 Promise.all 并行，但同一 Worker 内部编解码仍会占用同一个线程；两个 restoreMs 都是 wall time，会包含另一个包解析的等待，**不能将其相加**。最终 handoff 回应前完成可选写入，否则入场 runtime 会立即销毁 Worker。异步消息仍沿原队列顺序处理。

## 原生浏览器对照

基线 56613e4 的 `region-consumers-final-build`，最终候选 `curve-proofs-verified-build`，二者为独立、不可变生产构建。Edge headless、1280×800、同一玩家存档，SHA256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。各轮新页面／新 Worker、同一侧保留其自己的派生数据库；重置测试存档数据库。Date.now 固定，关闭使魔与自动化，暂停在线循环，以严格比较资源和评分。测量不与测试／构建并行。

| 指标 | 修改前 | 最终修改后 |
|---|---:|---:|
| 无缓存入场准备 | 13.917s | 13.988s |
| 两次保留缓存的入场准备 | 10.392 / 10.451s | 8.766 / 8.969s |
| 缓存启动平均 | 10.422s | 8.867s |
| 两次交接前曲线评分 | 1679.0 / 1700.5ms | 3.6 / 4.1ms |
| 接纳证明 | 无 | 22 项，11.0 / 6.6ms |
| 交接前全部准备 | 1816.5 / 1812.7ms | 121.0 / 120.5ms |
| 入场后产速全部可读 | 1.914 / 1.894s | 1.845 / 1.860s |

收益率计算仍约 6.89／7.12 秒，与之前接近；改善来自交接前评分的复用。并行恢复累计等待约 0.90～0.91 秒，区域包占其中约 0.88～0.90 秒，接纳证明另需约 7～11ms。曲线写入耗时约 41～42ms，与物理包约 316～331ms 并行；这些不是独立磁盘纯 IO 时间。

最终五轮包括冷启动、两轮缓存启动、单独修改曲线记录版本、单独破坏曲线文本。无效曲线记录恢复零条、曲线评分回到约 1.736／1.677 秒，入场约 10.480／10.482 秒，物理缓存仍独立命中，成功交接后重建曲线记录。五轮加基线三轮的产速、钱包、52 项曲线评分快照和重铸值严格一致，没有页面错误。

早期候选五轮同样一致，缓存入场均值约 8.81 秒；后续补强来源正文身份校验，再用最终五轮确认。`browser.json` 保存所有十三轮的阶段计时和结果散列，最终结果单列，不用较好的原型单轮替代。原测量／生产产物留在 `F:/temp/codex/curve-proofs-*`。

## 验证与剩余问题

66 项相关测试通过（curve-proof-cache、sidebar-curve-quality、curve-worker-lifecycle、curve-coupling、unity-gain、simulator-automatic-unity、save-simulation、region-cache-storage）。新增覆盖原图／引用同 rev 换正文、来源端换引用后禁止错误导出、上下文变化、不可用引用、分数不一致、版本／损坏回退、无数据库，以及已部署曲线阵 60 秒权威 tick 的状态／事件和最终评分／重铸一致。不是整个大型存档八小时结算验收。

最终 `pnpm run manus:build-source` 通过类型检查、生产构建及原包体预算，JS gzip 1212.8KiB／2073.5KiB。新增持久化内容不进入玩家存档。

真正首次精确几何、约 6.9～7.1 秒剩余生产准备及主线程挂载仍存在。Firefox、实体设备、低内存／实际 quota、现代存档 direct reload、长离线、真实输入延迟和堆峰值未覆盖。下一阶段应回到首次几何与其他生产热点；继续给曲线评分增加 Worker 的收益已经较小。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/curve-proofs-verified-build
python -m http.server 5207 --bind 127.0.0.1 --directory F:/temp/codex/curve-proofs-verified-build
node tools/audits/persisted-region-browser.mjs http://127.0.0.1:5207/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/curve-proofs-verified-browser.json cold,warm,warm,curve-wrong-version,curve-corrupt
```
