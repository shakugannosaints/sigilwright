# 研究界面重叠修复

## 复现与修改

- 原工程坐标使用 `chapter * 2`，每列放四项。III 章有十项、IV/V 章各十二项，超出两列，与后章占用同一坐标。复现六对：III.9/IV.1、III.10/IV.2、IV.9/V.1、IV.10/V.2、IV.11/V.3、IV.12/V.4。现在按实际列数累计各章起点，保留原研究 ID、前置条件、费用和成长。
- 320px 详情面板同时显示目标、队列、连研和研究按钮时，研究按钮右侧达到 1282.7px，超过 1280px 窗口。操作区改为换行，正文独立滚动，短窗口仍可使用底部按钮。
- 800×600、150% 缩放下，顶部标签被压成两行并与分支导航重叠。标签与分支按钮保持单行，在容器内横向滚动。

## 验证

通过 Codex 内置浏览器访问 `http://127.0.0.1:5188/tests/fixtures/research-layout.html`。夹具替换 localStorage 为内存 Map，使用第六章和大数资源，不读写玩家存档。

- 1280×720 / 100%、800×600 / 100%、800×600 / 150%、390×844 / 100%：实际 DOM 边界检查均无研究节点重叠、无详情操作按钮越出面板。
- 缩放场景正文 scrollHeight 420、clientHeight 252，可滚动；手机研修详情 scrollHeight 412、clientHeight 400，工程详情四个按钮全部可见。
- 手机工程详情费用列无相交。
- `pnpm exec vitest run tests/research-layout.test.ts tests/research-bulk.test.ts`：2 个文件、5 项通过。
- `pnpm typecheck`、`git diff --check`：通过。

截图：`before-detail.png`、`after-desktop.png`、`after-narrow-150.png`、`after-phone.png`。
