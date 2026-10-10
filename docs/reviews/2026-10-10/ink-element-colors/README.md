# 二阶元素与墨水配色验证

二阶元素图标此前沿用独立配色，与实际混出的墨色不一致。本轮让元素资源、彩墨资源及运行时主题变量共用 `core/ink/pigment.ts::inkColor`；同步独立绘图的 CSS 降级值及审计脚本。染色工具、染墨器和混合器的选择框旁增加所选墨色标记。外观缓存版本更新为 `classic-5`。

| 元素 | 等量基础墨 | 实际 RGB | 色彩方向 |
|---|---|---|---|
| 汽 | 炎＋潮 | 161, 153, 149 | 暖珠灰 |
| 熔 | 炎＋磐 | 207, 164, 111 | 琥珀金 |
| 霆 | 潮＋岚 | 135, 192, 214 | 冰青蓝 |
| 砂 | 磐＋岚 | 173, 205, 159 | 浅橄榄绿 |

混色、亲和度、收益、材料消耗与存档格式沿用现有模型。细彩线的显示提亮、亮芯及色晕继续只用于绘制。

## 验证

- `tests/ink-world.test.ts`、`tests/render.test.ts`、`tests/ink-analysis.test.tsx`、`tests/album-artwork.test.tsx`：35 项通过，1 项依赖外部存档的既有用例跳过。
- 四项新用例验证元素资源色、彩墨资源色、等量基础墨叠色和预混墨一致；两种混合法的对应元素亲和度均为 1。
- `pnpm run manus:build-source` 通过；最终标记与布局调整后类型检查、Vite 生产构建与体积检查通过。审计脚本语法检查通过。没有新增生产界面文案。
- 实际 Edge 浏览器逐项检查四种元素图标、墨水图标、CSS 色值、染色工具选择框及真实混合器节点色标，全部一致。
- 固定混色阵图切换选择前后产出均为 `14.432342426818568/s`，与上一轮外观验证记录一致。
- 1280 × 720 桌面及 390 × 844、英文、150% 字号下完成截图检查；移动端无横向溢出，染色弹窗保持在视口内，所选 `Thunder ink` 完整显示。浏览器无页面错误。

夹具使用内存存档，不读取或修改玩家存档；本轮没有进行完整毕业流程或全套测试。

## 画面与复验

[配色对照与工坊](palette-desktop.png)、[染色工具](studio-dust.png)、[真实混合器](mixer-desktop.png)、[手机英文大字体](mobile-en-150.png)、[结构化结果](checks.json)。

在仓库根目录启动 Vite，并在另一个终端运行已有 Playwright 脚本：

```powershell
pnpm exec vite --host 127.0.0.1 --port 5188 --strictPort
node docs/reviews/2026-10-10/ink-element-colors/verify.mjs
```

脚本使用本机 Edge；`SW_INK_QA_BROWSER`、`SW_INK_QA_TEMP`、`SW_INK_QA_URL` 可覆盖浏览器、临时目录和夹具地址。默认临时目录在 `F:/temp/codex/ink-palette-20261010-1441`；夹具入口为 `/tests/fixtures/ink-analysis.html?appearance&palette`。
