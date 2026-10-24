# 移动端体验优化

版本：0.4.0.6。对照源码：`63ff60e2`。验证环境为 Windows 上的 Microsoft Edge 与 Playwright WebKit；实际手机参与数为 0。

## 交互与布局

- 自动布局覆盖宽度小于 1024 px 的触屏平板，设置页继续提供自动、桌面、手机三种选择。
- 手机正常保存状态通过顶栏入口查看，异常保存保留完整恢复操作。矮横屏资源栏使用临时摘要；工坊工具移至侧边，解析收起为入口。
- 工坊直接显示名称、撤销、重做、取景和保存，其他操作集中到“更多操作”。触屏多选提供全选、增减选择、清空；蓝图提供框选与点端口连线。
- 阵位图补齐双指平移与缩放。第二指加入、取消、失焦和挂起都有对应的编辑回退与指针清理。
- 弹窗阅读缩放与可见视口共同确定高度，输入字段使用 16 px 起的字号，主要操作提供 44 px 触区。
- 导入在读取文件前检查分配边界，再使用现有文本限额。复制受限时选择原文供系统复制；准备好的 TXT／PNG 文件可通过下一次点按调用系统分享。
- 挂起与 BFCache 恢复共享幂等的离线结算边界；隐藏页面暂停展示绘图任务。

844×390 横屏工坊舞台由约 102 px 增至约 253 px。820 px 触屏平板的保存操作完整显示。

| 对照 | 优化结果 |
| --- | --- |
| ![横屏原布局](before-landscape.png) | ![横屏优化布局](after-landscape.png) |
| ![平板原布局](before-tablet.png) | ![平板英文大字](after-tablet-large-en.png) |

![320 px 手机大字](after-small-phone.png)

![触屏染色](after-paint.png)

![模拟键盘与安全区](after-keyboard.png)

## 验证入口

```powershell
pnpm exec vite --host 127.0.0.1 --port 5195 --strictPort
node tools/audits/mobile-experience.mjs http://127.0.0.1:5195 F:/temp/codex/sigilwright-mobile-experience
$env:MOBILE_ENGINE='webkit'
node tools/audits/mobile-experience.mjs http://127.0.0.1:5195 F:/temp/codex/sigilwright-mobile-experience
node tools/audits/mobile-subarray.mjs http://127.0.0.1:5195 F:/temp/codex/sigilwright-mobile-subarray
```

WebKit 通过 `PLAYWRIGHT_BROWSERS_PATH` 选择已安装的浏览器目录；`MOBILE_ENGINE` 只在对应进程中设置。

- 尺寸为 320×568、390×844、430×932、844×390、820×1180、1180×820、1440×900；每个尺寸检查中文／英文、100%／150% 字体，共 28 组布局。
- Edge 与 WebKit 各通过 125 项检查，未捕获异常数均为 0。完整结果见 [Edge](chromium-results.json) 与 [WebKit](webkit-results.json)。
- 补充复核各通过 17 项流程检查，涵盖双指操作后切换鼠标拖动、染色、复制、分享及键盘边界，见 [Edge 混合输入](chromium-hybrid-results.json) 与 [WebKit 混合输入](webkit-hybrid-results.json)。
- 新档通过实际点按完成绘图、保存、放置与点端口连线；后期状态由独立夹具提供，覆盖蓝图、阵位图、研究、星图、图录、书库及染色界面。
- Chromium 使用原生多点触摸事件，WebKit 使用原生单点操作及合成 Pointer Events 检查多指状态机。软键盘和安全区采用注入边界，文件分享采用能力及取消回调替身。
- 浏览器测试统一预置静音设置、拦截 HTML 媒体输出并挂起 Web Audio，Chromium 额外使用 `--mute-audio`。测试会主动验证静音输出保护。
- 相关回归 11 个测试文件、149 项通过；`pnpm lint`、`pnpm build` 通过。[七种子阵故障路径](subarray-results.json)继续支持触屏编辑，页面异常数为 0。

## 输入与绘图对照

`mobile-pan-performance.mjs` 在同一 Edge、390×844、DPR 3、CPU 4 倍降速下，对已完成的密集子阵执行三轮双指移动，每轮记录 48 个指针移动事件。

| 指标 | 对照源码 | 优化后 |
| --- | --- | --- |
| 三轮 P95 中位数 | 1.6 ms | 1.6 ms |
| 三轮 P50 中位数 | 0.8 ms | 0.8 ms |
| 相机操作新增主线程几何解算 | 0 | 0 |
| 本次帧像素 | 1,191,840 | 1,240,200 |
| 单次记录的绘图耗时 | 6.9 ms | 9.7 ms |

新布局提供更大的画布，像素量随实际容器增加。绘图耗时是单帧记录值；输入分位数来自三轮测量。完整数据见 [性能记录](pan-performance.json)，每帧上限继续为 4,194,304 像素。

## 通关档工具栏边界回归

修复前源码：`9412f643`。

七件毕业作品完成的校准档 `2026-10-20/amplifier-campaign/data/ordinary-graduated.txt.gz` 同时开放染色与对称工具。原布局预算漏算了手机按钮之间的 2 px 间距，并把染色按钮计入了分隔线后的分区，造成分区换列数量偏小。

布局现按前置工具、图元、后置工具分别计算列数，计入边框、内边距和分隔线。390／430 px 手机使用两排，320／360 px 手机在分组折叠后采用三排；触区保持 44×44 px。

| 视口宽度 | 修复前吸附按钮右缘 | 修复后右缘 |
| --- | --- | --- |
| 320 px | 353 px | 285 px |
| 390 px | 399 px | 366 px |
| 430 px | 445 px | 409 px |

| 390 px 修复前 | 390 px 修复后 | 320 px 修复后 |
| --- | --- | --- |
| ![通关档工具栏原布局](toolbar-before-390.png) | ![通关档双排工具栏](toolbar-after-390.png) | ![窄屏三排工具栏](toolbar-after-320.png) |

```powershell
node tools/audits/studio-toolbar.mjs http://127.0.0.1:5195 F:/temp/codex/sigilwright-toolbar-fix-20261025
$env:TOOLBAR_ENGINE='webkit'
node tools/audits/studio-toolbar.mjs http://127.0.0.1:5195 F:/temp/codex/sigilwright-toolbar-fix-20261025
pnpm exec vitest run tests/toolbar-layout.test.ts
```

该回归覆盖八种尺寸、中英文、100%／150% 字体，逐一检查工具按钮边界、触区及最右侧吸附按钮点按，并检查折叠菜单和染色返回。WebKit 批量切换尺寸时曾被性能提醒弹窗中断；布局夹具通过现有设置关闭性能提醒，独立执行工具栏检查。播放器及音频上下文沿用统一静音保护。

Edge 与 WebKit 各通过 32 组布局、137 项检查，页面异常均为 0，完整解锁与通关状态通过夹具初始化校验。布局单测 8 项、`pnpm lint` 和 `pnpm build` 通过；布局快照见 [回归记录](toolbar-results.json)，对照测量见 [修复前边界](toolbar-before.json)。

## 后续实机核验

Safari 真机软键盘与安全区、系统分享面板、Android 文件应用，以及设备温升和长时间内存占用列为后续实机核验项。自动化记录覆盖浏览器实现与可复现交互；新档到毕业的真人流程属于独立验收范围。
