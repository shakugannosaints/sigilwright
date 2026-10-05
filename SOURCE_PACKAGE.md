# 法阵工学 1.1.0 源码包

包含游戏源码、资源、依赖锁文件、测试、开发工具与设计／审计文档。玩家更新公告见 [docs/releases/1.1.0.md](docs/releases/1.1.0.md)，完整历史见 CHANGELOG.md；首页最新公告位于 src/ui/title/release110.ts。ReleaseNotes.tsx 按最新版本优先登记，保留历史版本翻页。

本版包含复杂法阵与存档性能优化、六章成长和费用重构、阶段工程、目标队列、分阶段自动化、绘图修复，以及法阵库文件夹和完整子阵依赖分享。界面沿用深蓝／金色风格。数值与流程仍有需要改进的地方，欢迎玩家反馈。

软件版本为 1.1.0，经济规则版本为 3，存档结构版本为 6。旧档保留已有资源、投资、研究、作品、蓝图、开放槽位与毕业记录；历史速通记录保留经济版本标识。更新前建议导出备份。

导出源码时使用 git archive 从当前已提交版本生成，包名记录版本号与短提交号，并另附 SHA-256 校验文件；不要把工作区未提交内容当作已提交源码发布。不包含 .git、node_modules 和 dist。解压后需安装依赖再运行；这是源码包。

分享构建脚本 scripts/manus-game-sharing/build.mjs 使用 https://sigilwright.manus.game 生成分享元数据；pnpm build 只生成本地产物，不执行部署。

## 部署源码同步包

部署服务器已有资源与依赖时，使用 `sigilwright-1.1.0-source-sync-<提交号>.zip`。同步包根目录直接对应项目根目录，包含 `src` 中的源码、`scripts`、根目录构建配置及 `docs/releases` 公告，不包含历史审计数据、测试、开发工具、字体、音频、图片、依赖或构建产物。包内文件均来自注明的 Git 提交，并附 SHA-256 校验文件。

本次 1.1.0 增补公告与源码同步包包括子阵和声修复、阵位图范围调整、升级和目标显示修复、选区加减选、自定义中心旋转、研究布局修复，以及冕晶购买与升阶独立开关。`src/content/testing` 中被游戏控制台引用的源码属于游戏功能，仍随源码提供；`tests`、截图、验证夹具和历史审计产物均不打包。

将文件覆盖到原项目根目录，保留服务器已有的 `public`、`assets`、`src/ui/styles/fonts`、`node_modules` 和其他未包含的文件；不要删除原项目后把同步包当作独立项目使用。依赖配置有变化时由服务器按锁文件安装，然后重新构建。本包不包含运行资源，不能独立部署到空目录。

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
- `docs/IMPLEMENTATION_PLAN.md`：当前架构、运行约束与 agent 交接信息。

根目录 `README.md` 保留了项目最初的模板说明；当前游戏的入口和开发方法以本文及 `docs/IMPLEMENTATION_PLAN.md` 为准。
