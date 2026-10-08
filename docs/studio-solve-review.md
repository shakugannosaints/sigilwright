# 工坊解算开关验证

日期：2026-10-08；版本：0.1.1.4 内更新。

关闭解算会取消编辑器的几何、经济、提示及图库后台任务；保存只发布原始文档。未解算设计及其引用者不能生产、参与阵位或作品进度评分，蓝图卡片可连线且不占槽位。开关状态随草稿持久化。几何与经济都完成后才解除精确保存文档的门禁；卡片仍需逐张手动启用。循环引用的作品允许分别手动解算，使用门禁等所有引用文档完成后解除。

几何评分和 Decimal 递归生产保留各自算法，由 Studio 统一协调完成与取消；保存不再启动独立解算。经济任务移出手机抽屉，收起抽屉仍能完成手动解算。

## 通过的检查

- 11 个相关测试文件，98 项通过：studio-solve、studio-draft、generator-switch、studio-paint、preview-cache、preview-scheduling、economic-preview-lifecycle、saved-preview-reuse、sub-economic-program、save、localization。
- 引用图复用调整后，studio-solve、preview-cache、pure-detection-cache、saved-preview-reuse 共 21 项通过。
- Edge 桌面与 390×844 手机视口：关闭时绘制 100 个图元，几何、品质、发现及解算 Worker 提交数均为零；保存、卡片门禁、刷新恢复、取消 Worker、逐卡启用、嵌套双任务完成门禁均通过。手机抽屉关闭时亦通过。
- 压缩后的生产构建重复上述浏览器流程，通过且无页面异常。
- `pnpm run manus:build-source` 通过，包含类型检查与体积检查。JS gzip 2,095,131 字节，预算 2,097,152 字节；预算与浏览器兼容目标未提高。
- 字体覆盖检查通过：两份中文字体均无缺字；`git diff --check` 通过。

浏览器复现：启动 Vite 后运行 `node tools/verify-studio-solve.mjs`。可用 `SW_VERIFY_URL` 指定含 `tests/fixtures/studio-solve.html` 的开发或生产测试构建，`SW_VERIFY_DIR` 指定截图和临时目录。测试使用新的独立浏览器上下文，不读取玩家浏览器存档。

## 已有失败与边界

扩大检查发现 5 项既有失败，均在未修改 HEAD 的独立基线复现：sidebar-bonuses 的三项旧显示/倍率期望、library-summaries 的一项子阵品质固定值、i18n 的 `save.prepare.failed` 文案规则例外。这次没有修改这些期望或经济机制，也没有宣称全量测试通过。

暂停针对解算任务；图元绘制、吸附和画布渲染仍工作。浏览器验证为本机 Edge 的桌面与手机视口，不代表所有手机设备的性能测量。
