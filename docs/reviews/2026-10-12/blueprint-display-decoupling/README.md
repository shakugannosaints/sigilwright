# 蓝图显示与计算解耦：只读阶段

蓝图节点、连线、阵位显示与制墨设备明细不再在 React 渲染中调用完整阵图分析、配送求解或生产规划。主线程只读取完成的显示快照；冷缓存通过现有统一 `compute.worker.ts` 的新增 `blueprint` 角色计算。权威游戏收入、购买、重置、自动化、存档仍由原有 Game / runtime 负责，本阶段不迁移这些状态修改。

## 数据与归属

- 一个 Game 对应共享显示客户端，一个暖 Worker、一个执行中任务及最新待办。节点和连线共用一次发布的结果，不各自启动 Worker。
- 初次请求与语义变化使用 `analysisSnapshot`。暖库存帧只传余额字符串和各设备队列数量，避免三次每秒复制整份阵图库。正数队列数量变化属于库存帧；空 / 非空转换、配方、图稿及投资变化属于语义变化。
- 键包含几何 / 经济上下文、全部属性修正、保存阵图及引用修订、节点配置、连线和地脉；单纯拖动蓝图节点不重算。发送端绑定实际 Game.state 归属，接收端也核验快照键，旧存档、旧编辑或旧线程的回包不会成为当前数据。
- DTO 中 Decimal 显式编码为字符串；UI 解码回 Decimal。DTO 仅用于显示，不携带运行时 FLOW_DEPTHS 溯源，禁止回填权威流图、生产缓存或存档。
- 主线程已有有效权威配送缓存时，普通蓝图直接复用只读缓存视图，避免重复后台求解。视图按配送缓存对象复用，并对重复阵图去重；新增 `peekFlow` / `peekLey` 不会执行求解。
- 缺失 Worker、错误或超时会显示重试状态，不能回退为主线程同步解算。失败停止自动重试循环；隐藏、取消、卸载与切换存档会终止旧任务。制墨费用未知时暂停批量制作按钮，避免拿缺省品质估算收费。
- 未完成快照时保留保存连线的连接点，并预留标题按钮和数值列尺寸，避免短暂丢失连线或异步内容到达时反复触发尺寸测量。

## 验证

相关测试覆盖原生配送对照、Decimal 极大数、库存帧、材料不足 / 充足、引用与投资语义、拖动、队列空 / 非空、所有权变更、过期 / 重复回包、暖线程、取消、超时与失败重试。另覆盖生成阵开关、工坊解算、制墨生产 / 加工、阵图库缓存、原界面数字口径和包体统计。

原生 Edge 的自动验收结果见 `browser.json`：

| 场景 | 主线程配送读取 | 主线程完整阵图分析 | 主线程生产形态求解 | 结果 |
|---|---:|---:|---:|---|
| 冷缓存首屏 | 0 | 0 | 0 | 后台显示就绪，2节点 |
| 连续三次编辑 | 0 | 0 | 0 | 最新两图元结果，元素输出0.168→0.2 |
| 相同键替换存档归属 | 0 | 0 | 0 | 重新请求并恢复当前显示 |
| 提供的玩家存档 | 0 | 0 | 0 | 切换归属后36节点显示就绪 |
| 缺少 Worker | 0 | 0 | 0 | 可重试错误，无同步回退 |
| 恢复 Worker 并重试 | 0 | 0 | 0 | 显示恢复正常 |

桌面夹具为1280×800，缺失 / 重试夹具为390×844。没有未捕获浏览器错误。统一入口的 analysis、economy、hints、import、curve、recovery、saveLoad、library、blueprint 九种原生 Worker 契约均通过。该夹具隔离显示路径，没有运行整套 App 的在线生产循环，故这些计数不表示全游戏主线程不再计算，也不是整页 FPS / 长任务改善的测量。没有安装或验证 Firefox。

10个相关测试文件共102项测试通过。生产构建包含类型检查与原包体上限检查，JS gzip 为1.17MiB，低于2.02MiB上限，初始传输2.02MiB，低于4.4MiB上限；新增角色共享已有解算运行时，没有复制成独立的大包。

## 复现

```powershell
pnpm exec vitest run tests/blueprint-preview.test.ts tests/sidebar-bonuses.test.ts tests/generator-switch.test.ts tests/ink-production.test.ts tests/ink-processing.test.ts tests/studio-solve.test.ts tests/economic-preview-lifecycle.test.ts tests/library-summaries.test.ts tests/library-worker-reuse.test.ts tests/bundle-size.test.mjs
pnpm run manus:build-source
pnpm exec vite --host 127.0.0.1 --port 5197 --strictPort
# 另一终端：使用项目已有 Playwright 与本机 Edge，无新增依赖。
node tools/audits/blueprint-display-browser.mjs http://127.0.0.1:5197 D:/downloads/sigilwright-save-2-1791775687408.txt F:/temp/codex/sigilwright-blueprint-display-20261012/results.json
```

## 下一阶段边界

工坊与阵图库原本已经走后台预览，本阶段补齐蓝图显示路径。在线 tick、自动供给搜索、购买 / 重置中的权威求解，以及部分全局进度 / 重置面板的同步查询仍可能产生主线程成本。若迁移这些修改，需先建立单一状态修改归属、命令顺序、存档切换与过期提交协议；不能把本只读 Worker 的数据直接写回 live Game。SVG、缩略图、React布局和渲染也仍有自己的成本。
