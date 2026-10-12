# 全局经济显示解耦与整页 benchmark

本阶段将资源栏产速和排序、顶部重铸提示、三层重置收益／条件／投资预览、阶段晋升条件及全局研究追踪统一改为后台显示快照。余额仍直接读取轻量的权威钱包，实际产速使用原生生产规划的结果；缺失快照显示等待，不伪装为零产速。确认按钮使用显示快照控制可用性，最终点击仍执行原生 Game API 的实时核验与扣款。

## 协议与冷缓存衔接

蓝图与全局显示共享 `SnapshotPreviewClient` 的已有协议：一个执行中任务、最新待办、暖 Worker、小库存帧、序号／上下文／实际 state 归属核验、取消、看门狗和显式重试。全局显示新增 compute.worker 的 shell 角色，每秒最多三次更新；初次和语义变化传完整 analysisSnapshot，暖帧只传钱包、run/life/prestige、墨律世界当前数据与制作队列，不复制阵图库。按实际库存帧内容去重，暂停的经济不会不断重算；蓝图沿用相同上下文的分析对象，避免仅因新对象身份重绘缩略图。Decimal、打包预览的类型化数组与非有限预测时间显式编码；显示快照不采用为权威游戏状态。

恢复时间沿用独立 recovery Worker，但请求上下文改用存档归属和语义键，不再为准备请求而读取主线程流图。没有 Worker 时显示查询不同步重算；权威 Game 引擎仍可在不支持 Worker 的环境中正常运行。

移除显示查询后，首次在线 tick 会遇到冷的保存阵图缓存，不能以渲染调用归零作为验收。采用现有 `rememberProductionCache`／`rememberGeometryCache`／`rememberCurveScore` 接口复用后台的不可变分析缓存；按上下文、实际图稿与全部引用图稿校验，且只在存档 owner 与语义仍匹配时接纳。仅初次／语义变化传这些缓存，后续库存帧不重复传。几何采用已有 packPreview／unpackPreview 协议，接纳时重建 live context。禁止导入显示流图，native tick 仍自行求解配送、计划生产并结算收入。

CPU采样确认缩略图的 SVG解码、drawImage 与PNG编码仍占主线程时间。PNG改用toBlob与FileReader异步生成，保留自包含data URL、现有缓存与取消规则；这不表示浏览器会把所有绘制或编码成本移出主线程。

前台循环在生产缓存缺失时请求后台准备，并保留 last，等缓存就绪后按既有 elapsed 与5秒追赶上限运行 tick。准备期间保存文件的 lastSeen 只标记已结算时点，避免关闭后丢失等待区间；切换存档与停止循环释放旧准备订阅。错误保留显式重试入口，不将后台失败改成一次主线程分析。

## 验证方法

使用玩家原始存档 SHA-256 `61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a`，固定1280×800、本机 Edge、完整 App、Vite开发服务。基线来自本阶段修改前的提交 `568051a`，在独立临时 checkout 运行；两侧使用同一 benchmark 驱动，各三次独立页面。

每次关闭自动购买、重置和供给，使存档／布局一致。先确认实际蓝图页面与资源产速存在且就绪，再等待画布编码活动安静两秒，测量蓝图显示、星图页面连续六次真实微小图稿编辑，以及30次100ms原生在线 tick。编码安静不保证所有阵图库和绘图任务都结束，故仍可能观测到延迟抵达的绘图开销。新版本在线驱动遵守前台循环的缓存准备门槛；等待后台时仍记录动画帧与长任务，随后正常推进相同的3秒游戏时间。记录查询次数、帧间隔、长任务及 native tick 时长，不将嵌套方法耗时相加。资源就绪时间与图像编码安静时点另记，不能只展示就绪之后的帧率。测试前重启服务，避免HMR让动态导入与页面使用不同模块实例；期间被该问题污染的候选数据均不用于下表。

`before.json`／`after.json` 保留每轮原始帧间隔、全部长任务、查询次数、tick耗时及最终原生产速；`comparison.json` 给出汇总与数值一致性检查。开发模式的结果不能直接称为生产构建FPS，也没有验证 Firefox 或实体手机。

## 实测结果与代价

下表为三轮汇总；长任务次数／总耗时为三轮合计，帧间隔P95合并所有样本。数值一致性：三轮均推进相同3秒，最终全部原生产速字符串逐项完全一致。

| 场景 | 帧间隔P95：前→后 | 长任务次数：前→后 | 长任务总耗时：前→后 |
|---|---:|---:|---:|
| 蓝图显示 | 50→33.4ms | 32→19 | 2778→3910ms |
| 星图连续编辑 | 50→33.3ms | 20→16 | 3238→2729ms |
| 星图在线运行 | 16.8→16.8ms | 0→1 | 0→108ms |

显示查询已经移走：蓝图场景原先3520次rate／21120次flow读取，星图编辑原先5390次rate／32576次flow与236次prestigePreview，改后这些显示场景均为零。在线场景仍有原生tick的计算，不能把它计为显示回退。

**没有得到所有指标都变快的结论。** 蓝图长任务数量下降但总耗时与峰值变差（峰值220→413ms），说明绘图负载仍未解决。首屏资源就绪中位数约24.63→34.20秒，后台准备更多且存在重复计算。原生tick P95约1.2→5.4ms，峰值3.5→186.5ms，最高值集中在首次在线结算。CDP主动调用未必出现在Long Tasks API中，所以必须独立呈现tick峰值，不能用在线“只有一个长任务”掩盖该开销。

下一步应先处理首次tick的加工／解锁检查冷缓存，以及缩略图绘制和重复后台准备；暂不扩大到权威状态迁移。当前是显示架构解耦完成、性能收益仍有取舍的阶段。

103项相关测试、类型检查及生产构建通过。Edge原生十种compute Worker契约全部通过，包含缺失Worker、显式重试和存档归属替换。异步PNG输出通过32×32逐像素纯红RGBA验证及取消检查，仍是自包含PNG data URL，见browser.json。JS gzip约1.17MiB（1202.8KiB），低于2073.5KiB上限。没有运行全量测试。

## 复现

```powershell
# 两个版本分别启动 Vite；基线提交568051a，改后使用当前代码。
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5198 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/shell-before.json before
node tools/audits/shell-display-bench.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/shell-after.json after
pnpm exec vitest run tests/shell-preview.test.ts tests/blueprint-preview.test.ts tests/resource-order.test.ts tests/recovery-worker-lifecycle.test.ts tests/prestige-display-performance.test.ts tests/prestige-investment.test.ts tests/prestige-progress.test.ts tests/save-recovery-runtime.test.ts tests/ink-production.test.ts tests/thumbnail.test.ts tests/nested-scene-cache.test.ts tests/nested-tiles.test.ts
pnpm run manus:build-source
```

## 仍在主线程

在线 tick、自动化／供给决策、购买、重置和存档修改仍归 Game／runtime 管理。这次没有把权威状态放进 Worker。SVG缩略图、React布局、部分研究／图鉴详情查询及用户操作中的即时核验也仍有自己的成本；应根据整页 benchmark 的剩余开销决定后续范围。
