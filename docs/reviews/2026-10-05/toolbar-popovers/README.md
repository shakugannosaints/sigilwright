# 工具栏菜单回归

开发服务器打开 `/tests/fixtures/toolbar-popovers.html`。页面使用真实 Toolbar / ActionBar 和独立的内存存储，不读取玩家存档。

- 左侧图形分组：展开后在工具栏与菜单的 8 px 空隙停留 1.2 秒，菜单仍打开；选择星形，再选择 `{6/2}`，工具参数更新且菜单关闭。
- 上方构造菜单：点击“测试圆形构造菜单”，展开内接多边形选项，在按钮与菜单的 6 px 空隙停留 1.2 秒，菜单仍打开；进入选项并点击，图元数从 1 变为 2，菜单关闭。
- 两处菜单均验证外部点击和 Escape 关闭。
- `toolbar-layout.test.ts` 与 `triangle-circles.test.ts`：19 项通过。
- 全项目类型检查受其他工作生成的 `tools/audits/wasm-bench/interstice.generated.ts` 未使用变量错误影响；使用继承原配置且仅排除该文件的临时配置检查通过。

截图：`slow-crossing.png`、`actionbar-slow-crossing.png`。
