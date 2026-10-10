# 彩墨外观验证

本轮将染色路径改为细彩线、亮芯和轻微色晕。彩线宽度由 1.9 降至 1.25，亮芯为 0.4；三条低透明度描边模拟色晕，不使用逐路径模糊滤镜。显示层保留颜料色相并提亮暗色，原始 RGB、混色、资源消耗和增幅计算保持原有规则。

工坊 SVG、密集工坊 Worker、子阵 SVG／Worker／位图、缩略图和 PNG 共用 `coloredPaths`。子阵彩墨继承宿主线宽及深度透明度；外观版本更新为 `classic-4`。同时修复密集工坊的彩墨重复覆盖，以及 PNG 根层遗漏彩墨、字面 RGB 被替换为金色的问题。瓦片留边覆盖完整色晕。

## 验证结果

- 相关 Vitest：7 个文件，52 项通过，1 项需要外部存档的既有用例跳过。
- `pnpm run manus:build-source`：类型检查、生产构建和体积检查通过。
- 字体子集检查：1428 个字形，两套中文字体均无缺失。
- 使用本机 Edge 的独立临时配置实际渲染，测试夹具使用内存存档，不访问玩家存档。
- 基础四色、混合四色、24 圆密集阵图和 12 个密集子阵均完成截图检查。密集工坊常态无 SVG 彩墨重复覆盖；选中一条路径后仅由 SVG 绘制该路径的五层彩墨。
- 实际 768 × 768 PNG 保留蓝、绿及中性色；导出前后产出均为 `14.432342426818568`。
- 1280 × 720 桌面及 390 × 844、英文、150% 字号完成检查；移动端文档宽度等于视口宽度，无横向溢出。无浏览器页面错误。

没有进行完整毕业流程或全套测试；记录中的单次绘制耗时只用于诊断，不作为性能基准。

## 画面与原始记录

- [基础四色](base-desktop.png)、[混合四色](mixed-desktop.png)、[实际 PNG](mixed-export.png)
- [密集彩墨](dense-desktop.png)、[选中路径](dense-selected.png)、[密集子阵](nested-desktop.png)
- [移动端英文大字体](mobile-en-150.png)
- [结构化检查结果](checks.json)

## 复验

在仓库根目录启动开发服务器：

```powershell
pnpm exec vite --host 127.0.0.1 --port 5187
```

随后运行：

```powershell
node docs/reviews/2026-10-10/ink-appearance/verify.mjs
```

脚本使用仓库已有 Playwright。`SW_INK_QA_BROWSER` 可覆盖浏览器路径，`SW_INK_QA_TEMP` 可覆盖临时目录；默认使用本机 Edge 和 `F:/temp/codex/ink-appearance-20261010-1348`。截图及检查结果写回本目录。手动预览入口为 `/tests/fixtures/ink-analysis.html?appearance`。
