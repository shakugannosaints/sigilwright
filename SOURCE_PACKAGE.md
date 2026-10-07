# 法阵工学 0.1.1.4 源码包

发行版本统一使用 `0.1.x.x`，表示游戏仍在开发与调整阶段。原三段发行号统一前加 `0.`；已交付的历史压缩包及校验文件保留原文件名和内容，新源码包使用四段发行号。

完整仓库包含游戏源码、资源、依赖锁文件、测试、开发工具与设计／审计文档；向已有部署同步时采用下述部署源码同步包。玩家更新公告见 [docs/releases/0.1.1.4.md](docs/releases/0.1.1.4.md)，完整历史见 CHANGELOG.md；首页最新公告位于 src/ui/title/release114.ts。ReleaseNotes.tsx 按最新版本优先登记，保留历史版本翻页。

本版汇总全部已提交更新，新增按面积传递的子阵生产负载与整份引用锚定、真实引用负载和面积明细、进入游戏后的分析与离线补算进度、活动存档优先读取和已验证快照复用、星图弹奏彩蛋，并补充蓝图生成阵开关与几何等价判定的近期改进。复杂嵌套旧图可能因实际承载而降低生产；品质 P、固定试炼和解锁认证保留原评分口径。顶部测试版提示原文保留。

此前更新在 0.1.1.2 基础上新增图录与阵图的 PNG／原生 SVG／分享码统一入口、简洁法阵卡片，修复定宽与圆弧的等价描边、吸附方向、小尺寸拱高及手柄误选；完善图谱发现条件、首次奖励、完整方位与噪声成员识别，并按螺线空间顺序判定黄金生长。旧存档改为后台读取，增加超时、取消与按存档位隔离的启动保护。边界研究已全部停用，无穷入口及后续玩法已撤下。顶部仅保留上一版同一条测试版本说明，原文不变。

最新补充包括辅助线一键显隐、画布与分析详情的阵核高亮定位、图元自定义名称、当前页面专用搜索，以及可持久保存选择的简体中文／英文界面。语言切换保留未保存阵图和编辑状态，不修改游戏数值、存档版本或解算逻辑；玩家自定义名称和铭文字形保持原样。设置页已移除爱发电链接，首页及历史公告均支持中英文。

本次补充首页存档卡顿修复：离线结算、首次法阵解算和普通标题页生产／自动化在后台执行，进入游戏前交接匹配的计算缓存；读取与结算分别支持 10 秒／60 秒超时及取消，失败时禁止自动覆盖。新增异常图元计数、自动化相位、解压大小和分片总量保护；无法使用 Worker 或数据库的兼容路径也受工作量限制。收益、自动购买、解锁和速通暂停沿用原算法。149 项相关回归、类型检查、生产构建及实际浏览器验证通过，完整验收见仓库中的 docs/reviews/2026-10-08/startup-freeze-fix/README.md。

软件版本为 0.1.1.4，经济规则版本仍为 11，存档结构版本仍为 12。本次仅提升发行版本号，经济规则与存档结构版本保持不变。已有发现、购买权益、图录与毕业记录沿用现有兼容规则；几何误认修复可能使受影响旧图的品质与产出重新计算。普通回环保存不再触发无穷突破或重置钱包与产线。启动保护保留正常旧档的迁移、历史退款和离线结算规则；无法迁移的旧档保留原始数据，禁止自动覆盖，可备份、恢复或切换其他存档位。

完整轮廓与圆弧证明共用现有几何判据，阵核生产许可、有效描边、精度、研究与界环条件仍分别执行。修复前存错的圆弧拱高不猜测迁移，重新拖动吸附可修正。相关验收见完整仓库中的 docs/reviews/2026-10-07/circular-boundaries/README.md 和 docs/reviews/2026-10-07-pentagon-snap/fix-verification.md。

蓝图生成阵新增按卡片独立保存的开关，关闭实例停止生产并退出阵位图判定，同时释放阵位并保留端口和连线。满阵位新放入的生成阵自动关闭；已有存档中未配置开关的节点保持原状态，开关无需迁移存档格式。

绘制方式对照现已覆盖当前全部 9 个具名阵和 36 个绘图拾遗，以及结构、全局、派生和阵核规则。修正分段、反向、混合绘制下的闭合搜索、交汇、对称、辐条与部分拾遗判定。原有笔画成本和阵核许可保留；更完整的几何识别可能使旧图的品质、收益或图案发现重新计算。完整仓库中的验收报告见 docs/reviews/2026-10-07/geometry-parity/README.md。

具名阵与拾遗现按声明的原生绘图工具解锁，不再额外按分组章数限制；直接、拼接及混合绘制共用实际几何验收。旧档已有发现保留，不重复发奖。首次即时奖励分别检查升级开放、当前产出、上限及正常重置资格，永久保底仍在对应升级开放后应用。相关回归为 tests/named-progress.test.ts、tests/curio-rewards.test.ts 和 tests/named-adversarial.test.ts。

此前已修正共享边造成的三线共点误判，验证不同直线与不同三角轮廓的独立来源；室利耶陀罗只统计同轴构图内部的有效共点，明点加成使用同一计数。参考图与结业构图已更换为 21 处有效共点的九三角示例，18 处门槛保留。参考构图集中于 src/content/testing/yantra.ts，源码同步包包含其完整运行依赖。受误判影响的结构收益按新规则重新计算，旧档已有发现与已认证毕业记录保留。完整验收见 docs/reviews/2026-10-07/yantra-false-positive/README.md。

统一分享在打开窗口时捕获母阵与依赖图，图录母阵来自收录根稿，引用子阵来自当时阵图库。图片、SVG 和代码使用同一份内容，分享不写游戏状态。五项边界研究保留定义但全部停用，普通购买和作弊码均无法解锁；源码已移除无穷入口及后续玩法。分享验收见完整仓库中的 docs/reviews/2026-10-07-design-share/README.md，研究停用与旧档兼容回归见 tests/boundary-disabled.test.ts。

导出源码时使用 `git -c core.autocrlf=false archive` 从当前已提交版本生成，包名记录版本号与短提交号，并另附 SHA-256 校验文件。逐文件核验归档内容与该提交的 Git blob 一致，避免 Windows 换行转换改变交付内容。不包含 .git、node_modules 和 dist。

分享构建脚本 scripts/manus-game-sharing/build.mjs 使用 https://sigilwright.manus.game 生成分享元数据；pnpm build 只生成本地产物，不执行部署。

## 部署源码同步包

部署服务器已有资源与依赖时，使用 `sigilwright-0.1.1.4-source-sync-<提交号>.zip`。同步包根目录直接对应项目根目录，包含 `src` 中的源码、`scripts`、根目录构建配置及 `docs/releases` 公告，不包含历史审计数据、测试、开发工具、未变化的字体、音频、图片、依赖或构建产物。包内文件均来自注明的 Git 提交，并附 SHA-256 校验文件。

本次需要同步两份已更新的运行资源：`src/ui/styles/fonts/NotoSansSC.subset.woff2` 和 `src/ui/styles/fonts/NotoSerifSC.subset.woff2`。它们修复中文缺字并覆盖新公告；保留服务器中的旧字体会漏掉这项修复，因此两份文件随同步包提供。其余资源继续复用。`src/content/testing` 中被游戏控制台引用的源码属于游戏功能，仍随源码提供；`tests`、截图、验证夹具和历史审计产物均不打包。

将文件覆盖到原项目根目录，更新包内的两份中文字体，保留服务器已有的 `public`、`assets`、其余字体、`node_modules` 和其他未包含的文件；不要删除原项目后把同步包当作独立项目使用。依赖配置有变化时由服务器按锁文件安装，然后重新构建。本包不包含完整运行资源，不能独立部署到空目录。

### 撤下功能的旧文件清理

如果部署端曾同步 `10314d6` 或其他含无穷原型的版本，覆盖更新还须移除以下已经撤下的旧源码／测试文件。普通 ZIP 覆盖不会删除旧文件；项目类型检查包含整个 `src`、`tests` 和 `tools`，残留旧文件可能引用已移除的接口而导致构建失败。只移除列出的文件，保留其他源码、资源与玩家存档。

```text
src/core/infinity/analysis.ts
src/core/infinity/entry.ts
src/core/infinity/model.ts
src/core/infinity/progression.ts
src/ui/infinity/InfinityCanvas.tsx
src/ui/infinity/InfinityTransition.tsx
src/ui/infinity/InfinityWorkshop.tsx
src/ui/infinity/N0Rite.tsx
src/ui/infinity/infinity.css
tests/fixtures/infinity-entry.html
tests/fixtures/infinity-entry.tsx
tests/infinity-entry.test.ts
tests/infinity.test.ts
```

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
