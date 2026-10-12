# Shell 几何结果的原生分批交接

已降低大结果的主线程 JSON 解码成本，并修复旧通道丢失几何 Map／Set 的问题。首轮冷启动 CPU 采样中，`unpackShell` 累计约 151.7→21.3ms，通用显示客户端的接收回调约 167.6→48.6ms。但三轮完整 App 对照没有证明整体启动更快或长任务减少。

## 修改与契约

旧 shell 通道将已打包的 Float64Array／Uint32Array 再转成 JSON 数组，主线程使用逐字段 reviver 还原整个几何图。玩家存档的单份缓存 JSON 达 6,043,741 字符。递归编码还把 Features 的 `src`、`byId`、`paint`、`aliases` Map 及 `applied` Set 编成空对象；缓存接纳不会替它们恢复成员。

新通道继续用 JSON 保留 Decimal 产速、预估及标量缓存，几何使用浏览器原生 structured clone，并转移 `packPreview` 新分配的五组点缓冲。每份图稿独立一条消息，标量缓存先交接。被转移的缓冲不属于 Worker 内部分析缓存；主线程恢复点对象，但不重新分析边界。原生消息保留 Map、Set、非有限数及对象引用关系。

`cacheOnly` 消息经过原有 owner／key／seq 校验后只接纳缓存，不替换可见显示、不通知 React，也不提前释放任务；每条 partial 续期看门狗，最后一条消息才释放任务。冷启动仍先显示原生产速；暖库存更新仍只有一份最终显示，编辑的新缓存分批交接但预估完整发布。后段失败保留已显示产速，沿用显式重试。

同步 `evaluate` 保留完整 JSON 的兼容接口，Map／Set 使用显式标签还原，typed array 内的非有限数也保留。持久化存档、研究价格、权威 tick、钱包和重置流程均未修改。

## 同条件对照

基线 `19dd56f`。玩家存档 SHA-256 为 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`。Edge、1280×800、完整 App、Vite 开发模式，每侧三份独立页面；冻结自动购买、供给和重置，执行六次小幅真实编辑、30 次原生 100ms tick。测试、构建和其他浏览器验收与 bench 分开运行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 首轮冷启动 `unpackShell` 采样 | 151.7ms | 21.3ms |
| 显示客户端接收回调采样 | 167.6ms | 48.6ms |
| shell 最大 JSON 文本 | 6,043,741 字符 | 743,002 字符 |
| 编辑帧间隔 P95／峰值 | 16.9／49.9ms | 16.8／33.5ms |
| 蓝图帧间隔 P95 | 16.8ms | 16.8ms |
| 蓝图窗口长任务 | 5 次／340ms，最大 88ms | 6 次／400ms，最大 88ms |
| 在线帧间隔 P95 | 16.8ms | 16.8ms |
| 原生 tick P95／峰值 | 5.4／22.4ms | 5.9／24.3ms |
| 首次收益中位数 | 19.50s | 21.09s |

首次收益各轮为 19.45／22.28／19.50s 与 21.09／21.23／20.09s。两侧编辑、在线窗口均无长任务；六轮最终原生产速逐项完全相同，无页面错误，显示窗口原生经济查询为零。没有断言全存档或最终钱包逐字一致。

743,002 字符仅表示剩余 JSON，不是完整消息字节数：原生几何图仍要克隆，点缓冲仍占内存。CPU 数字为首轮替换存档至蓝图窗口结束的累计栈采样，类别重叠，不能相加；它也不是单条消息最大阻塞时间，没有单独测 native clone 或堆峰值。

此次保留修改的依据是移除了可确认的解码开销并修复集合丢失，不能据此宣称整体启动或所有设备更快。图库接收回调仍约 76ms，点解包约 54ms（包含图库），浏览器 `measure` 约 3.7s；React 开发渲染、缩略图编码及原始几何准备仍存在。下一步应针对图库交接和缩略图做独立归因，并以生产构建核验渲染成本。未验证 Firefox、实体手机、低内存设备或生产构建 FPS。

## 验证与重现

76 项相关测试通过，覆盖 native transfer、缓冲脱离后暖缓存可用、Map／Set 及 Decimal／非有限数、静默接纳、旧 owner 拒收、分批期间排队、后段错误保留产速，以及蓝图、加工、曲线、恢复预估和快照契约。类型检查、生产构建和体积检查通过：JS gzip 1206.6KiB／2073.5KiB。

Edge 原生十种 Worker、缺失 Worker／重试、同 key 换 owner 和玩家存档替换通过。shell 原生夹具部署子阵并断言每条几何消息仅含一份图稿、为 cacheOnly、Map／Set 成员类型保留。没有运行全量测试。

`before.json`／`after.json` 保存完整 bench，`comparison.json` 保存源码 SHA 和产速一致性，`profiles.json` 保存 CPU 摘要与原录制 SHA，`browser.json` 保存原生验收。原始 CPU 录制为临时文件，不提交。

```powershell
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/handoff-after.json after 3 profile-cold
node tools/audits/blueprint-display-browser.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/handoff-browser.json
pnpm exec vitest run tests/shell-preview.test.ts tests/blueprint-preview.test.ts tests/ink-processing.test.ts tests/prestige-display-performance.test.ts tests/recovery-worker-lifecycle.test.ts tests/curve-worker-lifecycle.test.ts tests/analysis-snapshot.test.ts
pnpm run manus:build-source
```
