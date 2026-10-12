# 入场冷准备与跨启动物理缓存

试验有效，但幅度有限。新增分段计时和生产入场 Worker 的持久物理区域缓存，重复打开同一存档的入场准备从 **14.58 秒降至 11.22／11.15 秒**（均值 11.19 秒，减少约 23.3%）。真正首次导入仍需精确冷计算，约 14～15 秒；尚未做到无感，也没有证据表明浏览器速度已是上限。

## 剩余耗时

同一生产构建，Edge headless，1280×800，玩家存档 SHA256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。固定页面 Date.now，存档副本 lastSeen 同步，关闭使魔和自动化、暂停在线循环，使各轮钱包、曲线及重铸值可直接严格比较。每轮关闭页面并新建页面／Workers，同一浏览器上下文和 origin 只保留派生几何数据库；测试存档数据库重置。全流程走真实迁移、`enterPreparedGame()`、生产 App 和 Shell 显示。

| 阶段 | 无磁盘缓存 | 保留缓存后两次 |
|---|---:|---:|
| 入场准备（包含交接、缓存读写） | 14.583s | 11.222 / 11.155s |
| Worker 收益计算 | 12.054s | 7.817 / 7.662s |
| 其中区域构建／对应检查 | 6.840s | 2.364 / 2.338s |
| 磁盘读取、验证及接纳 | 2.3ms（未命中） | 877.6 / 843.6ms |
| 交接前完整识别与曲线准备 | 1.773s | 1.704 / 1.844s |
| 可选缓存写入及编码 | 289ms | 305.5 / 284.5ms |
| 入场后全部资源产速可读 | 2.014s | 1.773 / 1.807s |

新增 `SaveSimulationEngine` 的 load、simulation、rates、productionPack、handoffPreparation、geometryPack、serialize 计时和 regionHits／regionMisses／regionSolveMs，IO 单独计时，engine total 不包含 IO。非离线推进的本轮 simulation 接近零，不能推断长时间离线也没有开销。

区域准备明显减少，缓存不是零成本。收益阶段减去区域时间后，仍有约 **5.2～5.5 秒**其他工作（Features、其他规则、键和预算序列化等尚未逐项分离）。另有约 1.7～1.8 秒完整识别／曲线准备、状态交接和 UI 挂载。不能把剩余全部归因于浏览器，也不能用 Worker 阶段时间当作界面就绪时间。

## 缓存范围与正确性

- 只在生产 `saveLoad` Worker 使用，开发模式禁用。持久版本使用 hashed compute Worker 的 `import.meta.url`，代码／内容 bundle 变化自动失配。UI 独立模块变化无需手动推进算法版本；更新 Worker、部署路径或 origin 时可能保守地丢失命中。
- 存于独立 `sigilwright.geometry-cache.v1` IndexedDB，单记录替换，旧版本不累积。不改玩家存档格式，也不持久化钱包、品质、经济奖励、生产流或未经正文验证的曲线标量。
- 使用现有精确物理输入签名：边界、来源及别名、实际图元正文、已证明反射轴。ID／rev 和量化坐标不能代替正文；输入变化自然不命中。支付上色仍按当前 paintDoc 单独挂接。
- 仅输出已完成、原计算耗时至少 50ms 的条目，按重算耗时／计量大小排序。最多 64 条、32MiB UTF-16 文本预算，内存继续沿用原 64 条／32MiB 预算及逐出策略。磁盘文本预算不是实际磁盘占用或堆峰值上限，哈希、解析和复制还有临时内存。
- SHA-256 校验文本，显式保留非有限数，校验记录结构；版本或校验失配走完整冷算。缓存是本地派生数据，校验用于意外损坏，不能防止主动修改本地数据的玩家。
- 数据库缺失、不支持、阻塞、超时、quota／事务失败都只丢失优化。数据库等待最多一秒，整个编码／哈希／接纳过程不承诺一秒上限。超时事务尝试 abort，晚打开连接立即关闭。
- 异步请求顺序由 Worker 内队列保持；首次模拟前只恢复一次。最终 handoff 回复前等待可选写入，否则 runtime 会立即销毁 Worker。多个会话覆盖缓存只会丢失命中，实际输入和版本仍需匹配。

先尝试的 16MiB 文本预算跳过较大的昂贵条目：仅恢复 3 项，入场 13.76→12.74 秒，效果不足。32MiB 与原内存预算对齐后最终存入 4 项，文本约 31.36MiB；随后删除编码时重复整包 stringify／parse，使写入约从 440ms 降为 285～306ms。各原型数据仍保存，不能用这些单轮差异声称稳定的性能收益；最终两轮暖启动更一致。

## 回退与验收

最终原生浏览器五轮包括冷启动、两次保留缓存、人工错误版本、人工破坏文本。版本错误及文本损坏均恢复零条、回到约 14.60／14.80 秒冷准备，并在成功 handoff 后重建记录。五轮 **全部产速、钱包、52 项曲线评分快照、重铸值严格一致**，无页面错误。现代存档 direct reload、长期离线及所有事件流仍未完整覆盖；此验收不是整个游戏状态逐字一致证明。

650 项相关测试通过（region-cache-storage、region-cache、save-simulation、save-loader、geometry-parity、ink-processing、shell-preview、reference-geometry），覆盖跨模块恢复、精确正文变化、版本／损坏拒收、不可用及超时回退、原模拟语义、上色／区域／引用几何和 Shell 接纳。`pnpm run manus:build-source` 类型检查、生产构建、包体检查通过，JS gzip 1211.3KiB／预算 2073.5KiB。

未测 Firefox、实体设备、低内存／quota 实机、慢网络、GPU 和堆峰值。重复启动受益于缓存，不代表首次精确几何变快；约半秒的主线程挂载任务也仍存在。继续投入应先细分那约五秒非区域生产工作，再检查完整识别／曲线准备的复用；不建议盲目增加 Worker 数量或放大缓存。

`browser.json` 为最终五轮证据，`prototype-16mb.json`／`prototype-32mb.json` 为早期试验。后者包括容量详情，前者未记录完整曲线 q 值，不能替代最终验收。可复核的生产产物及原记录保留在 `F:/temp/codex/persisted-region-*`。

```powershell
node tools/audits/build-startup-bench.mjs F:/temp/codex/persisted-region-final-build
python -m http.server 5202 --bind 127.0.0.1 --directory F:/temp/codex/persisted-region-final-build
node tools/audits/persisted-region-browser.mjs http://127.0.0.1:5202/tests/fixtures/shell-startup.html D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/persisted-region-final-browser.json cold,warm,warm,wrong-version,corrupt
```
