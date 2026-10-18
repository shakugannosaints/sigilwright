# 解算与渲染压力核查

`860443ba` 之后的 Worker 直接呈现、协作取消和密集搜索优化，及其正确性与剩余帧间隔问题，见 [后续处理](followup.md)。下文保留首轮基线和测量结论。

本次对完整 App、在线主循环、解算 Worker、绘制 Worker 和结果呈现做了压力测试，并修复重复计算、线程调度和密集线段内存问题。常见压力场景的交互停顿缩短；深层子阵呈现和极密线段的等待时间仍有明显问题。本记录不代表已消除全部卡顿。

## 测试条件与覆盖

- 基线为 `18b8acbe`，候选代码的归一化 SHA-256、硬件、阶段统计和采样热点见 [measurements.json](measurements.json)。
- 本机 Ryzen 7 5800X、16 个逻辑 CPU、RTX 3070 Ti；原生 Edge 155.0.4283.45，headless，1600×1000。CDP 确认 Canvas、合成和栅格化已启用加速，ANGLE 使用该显卡。
- 使用生产模式构建、原生 Worker、真实 `App` / `initializeSaves` / 在线循环。在工坊实际输入 `whosyourdaddy`，之后打开、等待、缩放与悬停、连续编辑 8 次；蓝图场景另滚动图库。
- 夹具用内存 localStorage、停用 IndexedDB，不读写玩家存档。普通三角、玩家“磐”、毕业炎生成阵、图库、蓝图，以及固定种子 74123 的 240/900 线段、144/400 圆、24/48 玫瑰曲线、144 染色圆，共 12 类场景。
- `PerformanceObserver` 记录主线程 long task，rAF 记录帧间隔，包装 Game 方法、Worker 消息并采样主线程 CPU；另外采样原生绘制 Worker，检查像素、故障恢复和实际蓝图生产。

每个场景为一次本机在线运行；自动化和成长继续运行。相同起点、输入与操作并不保证每一时刻经济上下文相同，数据用于定位与复核，不作为跨设备性能承诺。Node 组件采样共享进程缓存，不能把分段时间相加当作冷启动时间，也不能把 Worker 耗时当成主线程停顿。

## 定位与处理

1. **预览结果引用变化导致提示线程反复重建。** 缓存命中后再次展开结果对象，使相同几何的对象身份变化；提示和重绘依赖随之失效。`usePreview` 现在直接保留已有曲线品质的对象，也保留超出历史缓存预算的当前精确结果。240 线段场景提示 Worker 数从 84 降为 1，24 曲线从 68 降为 1。
2. **在线自动化在收益升级后反复解算相同几何。** 经济引擎原先连同几何一起废弃；筹资预测也重复同样工作。现在仅在几何上下文相同、根稿／实际可达引用正文、有限深度及回环祖先键完全匹配时复用数值几何。经济台账、染色、传输与当前回调重新计算，缓存限 16 MiB / 1024 项，不改变产出公式。工坊普通非子阵经济预览也可跨收益快照复用一份几何，具名识别仍按需完成。
3. **收益变化反复终止经济 Worker。** 使魔每半秒购买会让耗时任务无法完成。现在保留当前任务，随后只处理最新快照，并拒绝过期结果；几何规则变化和关闭预览仍取消。在线准备也只查询一次待办曲线评分，已完成同键评分不再逐帧遍历工具许可。
4. **900 条密集线段撑爆点对 Map。** 原算法为同一直线的所有交点对物化条目，可超过 1600 万项并抛出 `Map maximum size exceeded`。改用点与直线的紧凑关联、惰性枚举与保守直线预筛，保留原顺序、第一条来源和最终有限墨迹覆盖证明。没有提高预算或改变精度。首次解算可以完成，但连续编辑后仍会长时间等待。
5. **Worker 失败回退造成前台再次重算。** 上述异常曾沿回退路径在主线程触发约 12.93 秒 long task。现在有 Worker 的环境遇到解算异常、运行时错误或创建失败时显示失败状态，保留编辑能力；新输入或切换解算可重试。仅原生 Worker API 不存在时保留既有兼容计算。两类原生故障注入均确认失败时前台目标解算次数为 0，修改／重试后恢复。
6. **深层绘制耗在原生 Canvas。** 毕业阵一帧约 322 万次路径操作，5 秒 Worker 样本中 `stroke` 约 3445 ms，`addColorStop` 约 239 ms。已复用同一 placement 下的等价渐变，避免重复解析颜色、创建色标；六组旧／新原生 Worker 像素完全相同。这没有消除描边和前台位图呈现瓶颈，端到端结果没有提速证据。

组件采样还覆盖交点／特征、规则分析、经济、打包／还原、吸附索引与 20 次查询、绘图几何／计划及提示。候选 240 线段的规则分析约 594 ms、提示约 1622 ms；24 曲线分析约 1111 ms、经济约 1025 ms、提示约 1046 ms。吸附约 1～4 ms，普通结果还原约 5～16 ms，绘图计划约 1～4 ms；这些是该样本中的分量，不说明极大输入也同样便宜。初始与候选的五组固定输入数值指纹一致；正确性仍以独立边界 oracle 和经济冷算对照为准。

## 浏览器复测

下表为缩放／编辑／滚动阶段的最大主线程 long task，单位 ms，均不是 FPS 或解算总时长。

| 场景 | 基线 | 候选 |
| --- | ---: | ---: |
| 普通三角 | 218 | 96 |
| 240 线段 | 268 | 94 |
| 144 圆 | 186 | 77 |
| 24 玫瑰曲线 | 276 | 78 |
| 144 染色圆 | 193 | 103 |
| 玩家“磐” | 204 | 134 |
| 图库 | 181 | 74 |
| 蓝图 | 197 | 72 |
| 毕业深层炎生成阵 | 632 | 842 |

新增更大输入：400 圆为 140 ms，48 曲线为 85 ms，900 线段为 697 ms。12 个候选场景均没有采集到异常；11 个在连续编辑后达到完成状态。900 线段首次打开在约 27.28 秒后完成，但末次编辑后 45 秒窗口内仍未完成，不能视为完全通过。

玩家“磐”和毕业深层阵另外放入隔离夹具的真实蓝图，接入聚灵器，在线时间均继续推进，原生流图返回正产速且无异常。初始作弊资源很大，浮点余额增量不足以独立证明到账，本检查用实际生产路径、正产速与 tick 推进作为证据；固定状态的金额一致性由单元测试比较。

仍存在的热点：

- 深层阵完整首次呈现 18.11→20.86 秒，候选绘制 Worker 约 18.10 秒；交互最大停顿反而增大，主要落在 Canvas 呈现附近。渐变复用仅为局部优化，下一步需要单独测量并改造位图呈现／多百万路径绘制，不能宣称换 GPU 即可解决。本机已有浏览器图形加速。
- 开启深层阵或作弊预设后的首个在线准备／自动化仍可产生约 0.7～0.9 秒主线程任务；作弊码同步预设校验本身仍约 1～2 秒。权威 tick、购买和预测仍在前台。
- 900 线段的候选枚举仍很昂贵，且还原极大 Worker 结果可达约 0.1 秒；应继续优化算法及结果接纳，不能把“不崩溃”当作“交互顺畅”。

## 验证与复现

- TypeScript 检查、完整 App 与原生 Worker 的生产模式夹具构建通过。
- 71 项经济／预览／引用相关检查通过，32 项绘制相关检查通过、1 项跳过；密集线段回归和既有多边形独立 oracle 通过。几何／经济缓存分别核验原稿和引用正文变更、回环与深度、权限变化、旧结果不可变及冷算一致性。
- 六组原生画笔像素对照均为 0 个变化字节，涵盖不同墨色、渐变、虚线、透明度、DPR 与旋转／拉伸子阵。
- 全量运行 252.16 秒：4070 通过、6 跳过、2 失败。其中文案能力检查已在 `228e7f7d` 将删除／缺失引用状态准确归类，单独 4 项复测通过；该全量进程此前已载入旧测试。另一项 `paint-branches.test.ts:148` 的星图音高检查在独立解出 `18b8acbe` 的源代码上同样失败（期望 D4，实际 C4），本次不改动星图布局或音高。

主要入口：

```powershell
# 产出目录请使用本机临时盘的独立目录。夹具构建不覆盖发布包。
$auditOutput = 'F:\temp\codex\sigilwright-pipeline-stress-run'
node --input-type=module -e 'import {build} from "vite"; await build({build:{outDir:process.argv[1],sourcemap:true,rolldownOptions:{input:"tests/fixtures/pipeline-stress.html"}}})' $auditOutput
pnpm exec vite preview --host 127.0.0.1 --port 5196 --strictPort --outDir $auditOutput

# 另一个终端；须先创建独立的 Edge 会话，再打开相应夹具。
npx --no-install --package @playwright/cli playwright-cli -s=pipeline-stress open --browser=msedge
npx --no-install --package @playwright/cli playwright-cli -s=pipeline-stress goto 'http://127.0.0.1:5196/tests/fixtures/pipeline-stress.html?case=segments&count=240&profile=true'
npx --no-install --package @playwright/cli playwright-cli -s=pipeline-stress run-code --filename=tools/audits/pipeline-stress.cjs > "$auditOutput\segments-240.txt"
node tools/audits/pipeline-stress-summary.mjs "$auditOutput\segments-240.txt" $auditOutput "$auditOutput\segments-240.json"

# Node 分量诊断；与浏览器计时分开运行。
node tools/audits/pipeline-cpu.mjs "$auditOutput\cpu.json"
```

原生故障注入、实际生产和像素对照分别为 `pipeline-worker-failure.cjs`、`pipeline-production.cjs`、`pipeline-painter-parity.cjs`，均由相同独立 CLI 会话执行 `run-code --filename=...`。故障脚本会自行重载夹具。像素对照需通过 `referenceWorker` 查询参数提供另一份历史生产构建的 Worker URL；历史构建应使用同一压力夹具和操作。`pipeline-worker-profile.cjs` 仅在深层阵绘制过程中采样原生 Worker。完整汇总器 `pipeline-stress-archive.mjs` 校验 9 个基线与 12 个候选场景齐全，并记录源码指纹，输入文件约定见脚本。
