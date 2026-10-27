# 研究界面触屏拖动

版本 0.4.0.7；本地 Edge 无头触屏仿真，使用隔离内存存档的真实 `Codex`／`PanCanvas` 组件。测试全程静音。

## 复现与修复

从研究卡片按下并拖动，第一段移动后画布停止跟随。触屏隐式捕获最初属于卡片；超过拖动阈值后，组件将捕获移交画布。卡片的 `lostpointercapture` 冒泡到画布，被误当作画布失去捕获，从而清除拖动状态。

修复仅处理以画布自身为目标的捕获丢失事件，保留真正失去捕获时的取消逻辑。普通点击、购买判断、研究布局和数值保持原实现。

修复前相机第一段为 `(-390, -2263.5)`，第二段仍为相同位置；修复后第二段继续跟随到 `(-450, -2303.5)`。原始证据见 [before.json](before.json)，最终回归见 [portrait.json](portrait.json)、[small.json](small.json)、[landscape.json](landscape.json)。截图为隔离夹具，顶部测试控件不属于游戏界面。

![修复前](before.png)
![修复后](after.png)

## 验证

- 390×640、320×568、844×390 的组件可视容器，每组 13 项断言，共 39 项；桌面鼠标拖动也在每组末尾验证。
- 真实 Chromium CDP 触屏输入覆盖：卡片起拖、持续移动、状态保持、松手无误点击、新点击打开详情、双指缩放、逐指抬起、实际捕获丢失、系统取消和窗口失焦。
- 事件记录证实卡片捕获丢失后画布继续持有触点。原生取消与实际画布捕获丢失均结束拖动。
- `tests/codex-navigation.test.tsx`、`tests/research-layout.test.ts`：22 项通过。
- `pnpm lint`、`pnpm build` 通过。

复现命令：`node tools/audits/research-touch.mjs http://127.0.0.1:4217 F:/temp/codex/research-touch`；配合本地 Vite 服务。`RESEARCH_CASE=1` 使用小屏，`RESEARCH_CASE=2` 使用横屏。

本次验证针对本地源码和隔离组件；Safari／Android 真机及线上部署未测试。
