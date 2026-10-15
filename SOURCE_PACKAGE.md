# 法阵工学 0.4.0.0 源码包

> **玩法探索预览**
> 该版本是新的，对下一个阶段的玩法内容探索，主要修改、拓展了毕业后的流程，尚未形成稳定机制与数值。如果遇到问题，请随时反馈。

是的，一切都会有它的尽头，但不是现在。

本版主要调整毕业后的六阶段空间流程、立体阵核成长与研究定价，加入永久墨色、九条配色阵律及十二级精研，并将各阶段生产衔接到小世界自主运行。同步统一元素名称、补全大书库的判据和示例，修正部分几何判定及界面问题。完整公告见 [docs/releases/0.4.0.0.md](docs/releases/0.4.0.0.md)，首页公告来源为 `src/ui/title/release4000.ts`。

发行号为 0.4.0.0，存档 schema 18、经济版本 14。已有新版维度进度、阵图与已购研究保留；旧无穷存档沿用现有备份与迁移流程。更新前建议导出存档备份。普通二维篇的升级、价格与重置参数保持现有口径。

## 源码包内容

默认生成 `sigilwright-0.4.0.0-source-deploy-<提交号>.zip`，包含全部游戏源码、构建脚本、字体、音乐、分享图片和运行资源，可独立解压后安装、构建。排除 `.git`、`node_modules`、`dist`、测试、开发工具及历史审查输入。每个包附 SHA-256 校验和及 Git blob 文件清单。

`pnpm source:package` 从干净的已提交 HEAD 导出部署包；`--mode sync` 复用已有 `public` 与 `assets`，不能独立构建；`--mode full` 保留开发、测试和历史验证输入。本地打包不执行 push 或部署，部署方法见 [docs/deployment.md](docs/deployment.md)。

## 开发与构建

使用支持 Vite 8 的 Node.js（20.19+ 或 22.12+）与 pnpm 10.18.0。项目使用 TypeScript、React 与 Vite。

Windows 上请在 NTFS 目录安装依赖和构建。本机 F 盘为 exFAT，适合保存 ZIP，不适合 pnpm 隔离依赖布局所需的链接。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm build
```

`pnpm dev` 启动开发服务；`pnpm build` 执行类型检查、Vite 生产构建、包体检查及现有分享元数据生成，输出到 `dist`。该命令不发布到服务器。

`pnpm manus:build-source` 执行类型检查、生产构建和包体检查；`pnpm preview` 在 4173 端口预览构建结果。

## 向已有部署更新

按完整部署包的文件清单同步源码及运行资源。ZIP 覆盖不会删除旧文件；清理旧源码前，先备份部署端的开发、测试与历史资料。不要沿用已退役无穷／墨水玩法的旧同步清单。

当前毕业后玩法位于 `src/core/spatial`、`src/core/paint`、`src/content/economy/dimension.ts`、`src/content/economy/coating.ts` 与对应 UI。玩家存档保留在浏览器中，源码同步不替换玩家自定作品名称。

## 代码入口

- `src/main.ts`、`src/ui/App.tsx`：启动与界面外壳。
- `src/core/`：几何、生产链、配色、空间与存档。
- `src/content/`：阵律、图元、研究与数值配置。
- `src/ui/`：工坊、蓝图、空间布局、大书库及游戏界面。
- `public/`、`assets/`：音乐、分享和运行资源；字体位于 `src/ui/styles/fonts/`。
- `tests/`、`tools/`、`docs/agent-handoff.md`：完整开发仓库中的回归、模拟和技术交接资料，默认部署包不包含这些文件。

根目录 `README.md` 保留最初的模板说明，当前开发与构建方法以本文为准。
