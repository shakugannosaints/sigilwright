# 后台快照的序列化片段复用

连续编辑中反复编译整座图库的 JSON 已减少。三轮完整 App 对照，编辑帧间隔 P95 从 33.3ms 降到 16.9ms；首轮编辑 CPU 采样中，快照准备累计时间约 346.5→51.7ms。最终原生产速逐项相同。

## 修改与数据契约

shell、蓝图、图库、曲线和恢复预估等通道都使用 `analysisSnapshot`。原实现每次清空各设计的 history 后，将所有设计及图录重新 JSON.stringify；多个通道和连续编辑会重复遍历未改变的正文。

新实现按每个 Game／state owner 缓存图稿和图录的 JSON 片段，用弱引用保留记录：

- 正文引用、rev 或元数据变化时只重编对应记录；换 state owner 丢弃全部片段。同 ID／版本而换正文引用也会重编，不能只按 ID／rev 缓存。
- 标量元数据按值比较；图录 sig／named 等小型数组比较当前内容，可检测原地 push 或内容替换。设计历史始终从投影排除，历史变化不导致正文重编。
- 沿用 `SavePartsBuilder` 的不可变正文／修订约定：直接原地改正文时必须推进 rev。生产写入流程使用 clone(doc) 和 rev++；不能把未通知修订的任意深层写入视作可支持的操作。
- 钱包、研究、蓝图、地脉、列表顺序等根状态每次重新序列化；没有按几何键或一次通知缓存整份快照。草稿和速通记录仍排除，图录原稿保留，不删减可能影响进度的状态。
- 用真实 JSON 字符串拼接完整对象，不按字符串占位符替换，避免与玩家文字或嵌套字段碰撞。解析后的投影与原方式一致；字段书写顺序不属于协议契约。

Worker 仍接收完整 JSON，持久化存档格式、owner／key／seq 校验、权威 tick／钱包均不变。第一份快照和真正变化的大图仍需要编译；完整文本仍要复制、解析，未缓存的根字段仍有成本。每个活跃 Game 增加一份当前记录 JSON 的保留开销，没有测实际堆峰值。

## 同条件对照

基线 `9727601`。同一玩家存档 SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`，Edge、1280×800、完整 App、Vite 开发服务。每侧三次独立页面，冻结布局和自动购买／供给／重置；六次微小真实编辑及 30 次原生 100ms tick。`profile-edit` 仅记录每侧首轮编辑。测试、构建及其他浏览器核验与 bench 分开运行。

| 指标 | 修改前 | 修改后 |
|---|---:|---:|
| 编辑帧间隔 P95／峰值 | 33.3／66.7ms | 16.9／50.2ms |
| 编辑窗口长任务 | 0 | 0 |
| 蓝图帧间隔 P95 | 16.8ms | 16.8ms |
| 蓝图窗口长任务 | 7 次／406ms，最大 65ms | 5 次／325ms，最大 75ms |
| 在线帧间隔 P95 | 16.8ms | 16.8ms |
| 原生 tick P95／峰值 | 5.5／27.3ms | 5.3／25.0ms |
| 首次收益中位数 | 21.39s | 20.04s |

编辑每轮 P95：修改前 33.3／33.3／33.2ms，修改后 16.8／16.9／16.9ms。首次收益各轮为 21.39／21.55／19.21s 与 20.04／22.31／18.80s；冷启动波动仍明显，不应推断所有设备稳定提速约 1.35 秒。

全部最终原生产速字符串逐项相同，无页面错误；不等于全存档或钱包最终值逐字一致。显示窗口原生经济查询仍为零，在线继续执行原生结算。

首轮编辑采样：快照准备累计约 346.5→51.7ms；其中通用 serialize 约 344.2→16.1ms。新片段编译及签名等也消耗 CPU，不能只以 serialize 的降幅表示整体降幅。postMessage 采样约 46.8→59.2ms，没有改善；最大完整快照仍为 1,827,634 字符。改动减少了重复编译，没有缩小协议或证明传递更快。

蓝图窗口的大结果交接、React 开发渲染和浏览器 measure 仍存在，最大长任务本轮更高。下一步需单独定位交接，不宣称启动无阻塞。CPU 类别包含重叠，采样不是精确秒表。这是开发模式、单一固定存档和小幅编辑，尚未验证 Firefox、实体手机、低内存设备或生产构建 FPS。

## 验证与重现

63 项相关测试通过，覆盖旧投影／Decimal／转义文字等价、动态根更新、缓存复用、只编译变化记录、同版本换正文、rev 推进、历史排除、图录数组原地变化、owner 替换、顺序和删除。原 shell、蓝图、曲线、恢复预估及存档恢复测试保持通过。类型检查及生产构建通过，JS gzip 约 1206KiB，预算 2073.5KiB。Edge 原生十种 compute Worker、缺失 Worker／重试、同 key 不同 owner 和玩家存档替换核验通过。没有运行全量测试。

`before.json`、`after.json` 保留逐帧、长任务、原生 tick、Worker 请求与产速；`comparison.json` 保存源码 SHA-256 与一致性；`profiles.json` 保留 CPU 栈采样摘要及原录制 SHA-256，原始大录制仅作为任务临时文件；`browser.json` 为原生 Worker 核验。

```powershell
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/fragments-after.json after 3 profile-edit
pnpm exec vitest run tests/analysis-snapshot.test.ts tests/shell-preview.test.ts tests/blueprint-preview.test.ts tests/recovery-worker-lifecycle.test.ts tests/curve-worker-lifecycle.test.ts tests/save-recovery-runtime.test.ts
pnpm run manus:build-source
```
