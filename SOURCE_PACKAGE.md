# 法阵工学 0.1.1.2 源码包

发行版本统一使用 `0.1.x.x`，表示游戏仍在开发与调整阶段。原三段发行号统一前加 `0.`；已交付的历史压缩包及校验文件保留原文件名和内容，新源码包使用四段发行号。

完整仓库包含游戏源码、资源、依赖锁文件、测试、开发工具与设计／审计文档；向已有部署同步时采用下述部署源码同步包。玩家更新公告见 [docs/releases/0.1.1.2.md](docs/releases/0.1.1.2.md)，完整历史见 CHANGELOG.md；首页最新公告位于 src/ui/title/release112.ts。ReleaseNotes.tsx 按最新版本优先登记，保留历史版本翻页。

本版在 0.1.1.1 的工坊与子阵成长路线基础上，汇总深层增幅衰减、永久回路调谐、有限精研与费用调整，以及研究、地脉和预览性能优化、真实边界判定、图录高清快照和存档故障隔离与恢复。此次同版本补齐复杂阵图后台导入、渐进绘制、已解算阵图与子阵复用、固定试炼和经济预览缓存优化，并统一有限子阵展开下的对称与同调判定；新增可折叠的逐层结算明细、实例与元素通道计数，主负载显示采用实际生产口径，手机版分析页支持整体滚动。版本号仍为 0.1.1.2。新版顶部仅保留一条测试版本说明，数值与体验仍在调整，欢迎玩家反馈。

软件版本为 0.1.1.2，经济规则版本为 11，存档结构版本为 12。旧档保留已有资源、投资、研究权益、作品、蓝图、开放槽位与毕业记录，迁移已获得的子阵与串联能力；历史速通记录保留经济版本标识。更新前建议导出备份。

导出源码时使用 `git -c core.autocrlf=false archive` 从当前已提交版本生成，包名记录版本号与短提交号，并另附 SHA-256 校验文件。逐文件核验归档内容与该提交的 Git blob 一致，避免 Windows 换行转换改变交付内容。不包含 .git、node_modules 和 dist。

分享构建脚本 scripts/manus-game-sharing/build.mjs 使用 https://sigilwright.manus.game 生成分享元数据；pnpm build 只生成本地产物，不执行部署。

## 部署源码同步包

部署服务器已有资源与依赖时，使用 `sigilwright-0.1.1.2-source-sync-<提交号>.zip`。同步包根目录直接对应项目根目录，包含 `src` 中的源码、`scripts`、根目录构建配置及 `docs/releases` 公告，不包含历史审计数据、测试、开发工具、未变化的字体、音频、图片、依赖或构建产物。包内文件均来自注明的 Git 提交，并附 SHA-256 校验文件。

本次需要同步两份已更新的运行资源：`src/ui/styles/fonts/NotoSansSC.subset.woff2` 和 `src/ui/styles/fonts/NotoSerifSC.subset.woff2`。它们修复中文缺字并覆盖新公告；保留服务器中的旧字体会漏掉这项修复，因此两份文件随同步包提供。其余资源继续复用。`src/content/testing` 中被游戏控制台引用的源码属于游戏功能，仍随源码提供；`tests`、截图、验证夹具和历史审计产物均不打包。

将文件覆盖到原项目根目录，更新包内的两份中文字体，保留服务器已有的 `public`、`assets`、其余字体、`node_modules` 和其他未包含的文件；不要删除原项目后把同步包当作独立项目使用。依赖配置有变化时由服务器按锁文件安装，然后重新构建。本包不包含完整运行资源，不能独立部署到空目录。

## 开发与构建

使用支持 Vite 8 的 Node.js（20.19+ 或 22.12+）与 pnpm 10.18.0。项目采用 TypeScript、React 与 Vite。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm manus:build-source
```

`pnpm dev` 启动本地开发服务；`pnpm manus:build-source` 执行类型检查、生产构建与包体检查，输出到 `dist`；`pnpm preview` 在 4173 端口预览构建结果。`pnpm build` 在相同构建基础上附加已有分享元数据，不执行部署。

## 代码入口

- `src/main.ts`、`src/ui/App.tsx`：启动与界面外壳。
- `src/core/`：几何解析、经济与生产链、存档。
- `src/content/`：阵律、图元、具名阵和成长配置。
- `src/ui/`：工坊、蓝图、阵图库及其他游戏界面。
- `public/`、`assets/`：运行与分享资源；字体位于 `src/ui/styles/fonts/`。
- `tests/`：回归检查；`tools/`：模拟器和辅助工具。
- `docs/agent-handoff.md`：当前架构、运行约束与 agent 交接信息（完整仓库内）。

根目录 `README.md` 保留了项目最初的模板说明；当前游戏的入口和开发方法以本文及完整仓库中的 `docs/agent-handoff.md` 为准。
