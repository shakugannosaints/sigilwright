# 视觉来源

- 项目：当前本地 Sigilwright 二维版本。
- 色彩与字体：`src/ui/styles/base.css`，背景 `#0b0e1a`、`#0f1324`，结构金 `#e8c47a`，交互青 `#6fe3ff`，正文 `#ede7d8`。标题沿用 SW Serif，正文沿用 SW Sans。
- 标志：`public/favicon.svg`。
- 完整阵图：`docs/reviews/2026-10-22/ley-external/thumbnails/` 中的六张原生预览。
- 新构造笔画：按解析几何直接绘制 SVG，每一条可计费笔画来自实际数据。圈点、切点与辅助半径由单独的证明开关显示。
- 页面形式来自构造过程：同一画布保留阵位，步骤条逐笔累积，收益明细与当前图形同步。支持纯线稿及隐藏收益，便于单独判断视觉变化。
