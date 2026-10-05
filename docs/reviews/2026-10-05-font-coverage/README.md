# 公告标题字体回退修复

“法阵专业改制”的“专”（U+4E13）不在原 Noto Sans SC／Noto Serif SC 子集中，浏览器使用系统回退字体，笔形与其余标题不一致。

从本机已有完整字体重新生成中文子集，维持原字体版本和字重轴：Sans 2.004-H2、100–900；Serif 2.003-H1、200–900。原完整字体现存于其他项目资产，不修改原文件。拉丁与等宽字体保持原文件。

- 原公告文本有 86 个不同汉字缺失；当前全部源码／翻译扫描共有 162 个汉字缺失。重新生成后，两份字体的汉字缺失均为 0，“专”已包含。
- `tools/fonts/subset.py --check`：通过。
- `pnpm manus:build-source`：类型检查、生产构建与包体检查通过；字体共约 0.75 MB，首屏传输约 1.84 MB。
- 内置浏览器使用 `tests/fixtures/release-font.html` 对比标题和三项显眼提示，截图为 `before.png`、`after.png`。夹具使用内存 localStorage，不读写玩家存档。

字体生成脚本增加源码目录参数、中文字体选择及覆盖检查，临时目录适配 Windows。生成文件在复制到工作区前检查 cmap，避免丢失源字体中已存在的所需字形。

部署时需同步 `src/ui/styles/fonts/NotoSansSC.subset.woff2` 与 `NotoSerifSC.subset.woff2`；此前源码同步包保留旧字体，单独覆盖旧源码包不会修复此问题。
