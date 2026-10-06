# 页面上下抖动修复验证

用户视频：`D:/downloads/bandicam 2026-10-06 14-08-20-453.mp4`。复杂阵图重算时试炼栏消失，结果返回后恢复，画布高度和中心随之反复改变。

修复保留同一编辑会话的上次试炼结果，并从首次打开试炼起保持试炼栏存在；结果未就绪时禁用提交。绘图解析、子阵经济结果、全局加成和星图重置面板也在后台重算期间保留显示内容。显示缓存按存档、阵图、试炼或会话隔离，执行操作仍需当前结果。星图等待曲线评分时不在主线程重新计算曲线或重置收益。

## 实际位移

1920×1080、100% 缩放下，每轮连续修改 20 次并按动画帧采样 5.5 秒。每轮先等待首次结果就绪，测量连续重算期间的位移。

| 测量位置 | 修复前位移 | 修复后位移 |
| --- | ---: | ---: |
| 试炼画布顶部及高度 | 109.5 px | 0 px |
| 绘图解析栏头部、负荷栏 | 24 px | 0 px |
| 星图面板区及星图高度 | 33.796875 px | 0 px |

修复前试炼栏在 331 个采样帧中消失 117 帧，星图升阶及归一面板在等待评分时被移除。修复后的完整采样见 [production-results.json](production-results.json)，基线见 [before-studio.json](before-studio.json) 和 [before-stars.json](before-stars.json)。后台等待期间未出现试炼栏、重置面板消失或提交按钮可用的帧。

浏览器共复测 15 轮、4952 帧，其中后台等待 1588 帧，所有被测尺寸及位置的波动均为 0。覆盖试炼、普通绘图、子阵解析、全局加成及星图，并检查 1920×1080、1366×768、390×844 和桌面 150% 缩放。手机布局的解析抽屉关闭，解析栏尺寸为 0 的记录代表隐藏状态；该场景验证的是画布和试炼栏。独立测试存档隔离 localStorage，运行实际组件和 Worker，未启动游戏循环或保存玩家存档。

## 工程验证与范围

隔离验证基于提交 `f8672d05f8a1b7efb10bfa22f0635278aaf2d429`，叠加本次修复。输入文件校验值见 [source-hashes.json](source-hashes.json)。类型检查、包含主应用及测试页面的 Vite 生产构建通过；以下 5 个测试文件共 15 项通过：

```text
pnpm typecheck
pnpm test tests/pending-layout.test.ts tests/sidebar-curve-quality.test.ts tests/preview-cache.test.ts tests/preview-scheduling.test.ts tests/curve-worker-lifecycle.test.ts
```

`tests/stars-ui.test.ts` 中的旧费用断言在未叠加修复的基线也失败：第 52 行期望 1e6 冕晶点亮 10 颗星，实际为 4 颗；失败发生在渲染界面之前。当前共享工作区另有进行中的增幅经济调整，完整类型检查曾在 `amplifier-progression.ts` 第 33、47 行失败。本次提交只包含界面修复、回归测试和本验证记录。

复现入口是 `tests/fixtures/page-jitter.html`，通过可见测试控件执行编辑或切换界面。静态截图仅供布局参照，连续稳定性以逐帧数据为准。

[试炼绘图截图](fixed-trial.png)

[星图面板截图](fixed-stars.png)
