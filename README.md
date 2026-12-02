# 法阵工学 · Sigilwright

用二维几何构筑法阵、安排元素生产，并通过研究、星图和染色完善作品的浏览器增量游戏。界面支持简体中文与英文。

当前主线保留二维六章、交融与熔合炉、有限子阵、增幅阵、阵位图、作品图录及大书库。染色能力由星图购买，配色额度最高 48，精研最高十二级。

大书库提供按当前能力生成的法阵推荐、完整机制资料和主动展开的构图示例；界面术语可直接跳转对应条目。

技术栈为 TypeScript、React 与 Vite；Three.js 已移除，不是部署要求。背景使用 Canvas 2D，复杂二维子阵保留独立的原生 WebGL2 绘图后端。项目约定见 [AGENTS.md](AGENTS.md)，依赖以 package.json 与锁文件为准。

## 开发

使用 Node.js 20.19+、22.13+ 或 24+ 与 pnpm 10.18.0。Windows 请在 NTFS 目录安装依赖和构建。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

开发服务默认使用 3000 端口，可通过 HOST／PORT 环境变量调整。生产构建输出到 dist；本地构建不执行部署。

完整回归默认最多使用 4 个测试 worker，控制几何解算的并行 CPU 与内存开销；可通过 `pnpm test --maxWorkers=1` 限制为一个 worker 复核失败项。单项测试沿用各自的超时预算。

`pnpm lint` 检查游戏源码、测试、脚本及开发工具，采用 ESLint／TypeScript 推荐规则和 React Hook 调用顺序检查。`pnpm lint:hooks` 提供依赖数组专项诊断；审阅时结合 Game 的可变状态、语言切换与几何版本键判断更新时机。规则范围与本轮优化见 [代码质量审计](docs/reviews/2026-10-24/code-quality/README.md)。

`pnpm smoke` 使用已构建的 `dist`，在独立浏览器上下文中验证桌面新档绘图、保存、蓝图生产和刷新恢复，并保存截图与结构化结果。浏览器检查的具体配置及证据范围见 [验证基线](docs/reviews/2026-10-24/validation-baseline/README.md)。

在 Windows、Linux 或 macOS 上运行 `pnpm desktop:package`，可打包与当前机器架构匹配的独立桌面版。GitHub Actions 为 Windows x64、Linux x64 和 macOS Apple Silicon 自动生成可下载的桌面包。macOS CI 包使用本地签名，未经过 Apple 公证。

## 代码入口

- src/core：几何分析、生产结算、蓝图、配色与存档。
- src/content：图元、阵律、研究、星图与经济配置。
- src/ui：React／SVG 界面、工坊、蓝图、大书库与 Canvas 2D 背景。
- tests、tools：回归测试、模拟器与诊断工具。

完整构建和源码打包说明见 [SOURCE_PACKAGE.md](SOURCE_PACKAGE.md)，技术约定与重要边界见 [技术交接](docs/agent-handoff.md)，更新内容见 [CHANGELOG.md](CHANGELOG.md)。

含三维进度或作品的旧存档默认阻止直接载入并保留原始数据；可用支持相应内容的旧版打开，或明确选择兼容恢复、预览后写入目标存档位。不支持的内容随原始档案封存，可再次导出。二维存档与 SWDP1／SWD1 阵图分享继续兼容。

## 许可证

项目源码采用 [GNU AGPL 3.0](LICENSE)。字体、音频和其他第三方资源遵循各自的许可证，详见 [第三方资源说明](public/licenses/NOTICE.txt)。
