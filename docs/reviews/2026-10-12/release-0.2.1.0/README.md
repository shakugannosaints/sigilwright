# 0.2.1.0 本地发布验证

本轮将截至墨律 v4、加工试炼的已提交玩法与体验优化汇总为 0.2.1.0。首页、设置版本、`package.json`、中英文公告、独立更新公告、CHANGELOG 和源码交付说明同步更新；经济版本仍为 11，存档结构版本仍为 13。

公告使用趣味文本“号外！号外！最新魔法研究成果已在实验环境实现量产！”。顶部金色提示框继续强调实验预览、完整无穷阶段与平衡尚未定稿、手机崩溃暂无修复计划以及建议电脑浏览器游玩。验证状态如实更新为已进行相关测试与流程回放；0.2.0.0 等历史公告保留原文。

## 已完成的检查

- 公告、语言覆盖、术语、研究费用与加工试炼共 39 项相关测试通过；源码包与包体检查器的 6 项回归通过，共 45 项。
- `pnpm build` 通过，包含 TypeScript 检查、生产构建、包体预算和分享元数据组装。JavaScript gzip 约 1.17 MiB，首次传输约 2.01 MiB，沿用既有预算。
- 在实际生产构建中完成 [五项浏览器检查](browser.json)：公告趣味文本与醒目提示、历史翻页、手机视口无横向溢出并可到达存档说明、语言菜单切换完整英文公告、启动新游戏进入工坊。页面异常与 HTTP 错误均为零。
- 截图已检查：[桌面中文](desktop-zh.png)、[手机视口中文](mobile-zh.png)、[桌面英文](desktop-en.png)。浏览器使用独立临时上下文，未读取玩家存档。

默认源码部署包从干净的已提交 HEAD 导出，附 SHA-256 校验和与 Git blob 文件清单，含全部运行资源与本版公告。源码打包与本地构建均不发布服务器；Headless Edge 的手机视口检查也不代表实体手机崩溃问题已经解决。

## 复现

```powershell
pnpm exec vitest run tests/release-notes.test.tsx tests/i18n.test.ts tests/terminology.test.ts tests/ink-trials.test.ts tests/ink-research-costs.test.ts tests/source-package.test.mjs tests/bundle-size.test.mjs
pnpm build
pnpm source:package
```

当前玩法与数值实付证据见 [墨律 v4](../ink-pacing-v4/README.md)；这类恢复检查点计时不等于完整玩家游玩耗时。完整无穷阶段仍在设计中。
