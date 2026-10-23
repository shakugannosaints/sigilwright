# Sigilwright 原生工坊 · M1

Rust 原生桌面迁移的首个可运行版本。窗口使用 eframe/egui，法阵使用自定义 wgpu 管线，几何运行于后台计算线程，图稿和原始导入通过 SQLite 保存。

当前可使用圆、多边形、星形和线段绘图，导入已有图稿／文件夹／存档中的作品，查看子阵，编辑参数，移动、删除、撤销重做，保存原生图库并导出 SWD1／SWDP1 分享码。带引用的作品使用包含引用正文的图稿包。快捷键：Ctrl+O 导入、Ctrl+S 保存、Ctrl+Z/Y 撤销重做、F 适应画布，滚轮缩放、中键平移。

「新建三角链示例」展示独立的新档三角阵→凝聚器试算。它使用明确限定的初始状态，输入能力边界由实际 TypeScript 差分样本验证。原生战役、完整阵律、地脉收益、蓝图编辑、自动化及毕业后系统仍在后续迁移阶段；完整验收清单见 `../docs/native-migration.md`。

M2 核心现包含二维相交与轮廓拼合、区域及关系、递归对称、加工域、地脉共同支撑和占位、增幅结构证据、重叠税及有限引用程序。无窗口 CLI 提供独立的物理事实和地脉分析入口；桌面游戏流程按里程碑逐步接入这些已验证模块。

## 运行

Windows 包解压后运行 `sigilwright-native.exe`。包内 `portable.txt` 启用程序旁的 `data/` 数据目录，也可显式指定：

```powershell
.\sigilwright-native.exe --data-dir D:\SigilwrightData
```

导入过程保留原始文本和替换前的原生工作区快照。历史版本的存档在本阶段用于提取图稿及原文归档；完整存档迁移和战役接续需要后续规则与迁移引擎。色彩、铭文等字段随文档保留，当前画布显示几何线稿。

## 开发与验证

需要 Rust 1.91.1（当前验证版本）及 Windows MSVC 构建工具。仓库的 Node/pnpm 用于生成 TypeScript 对照夹具。

```powershell
$env:CARGO_HOME='D:\environment\cargo-circleart'
$env:CARGO_TARGET_DIR='F:\temp\codex\sigilwright-native-target'
cargo test --manifest-path native/Cargo.toml --workspace
cargo clippy --manifest-path native/Cargo.toml --workspace --all-targets
cargo run --manifest-path native/Cargo.toml --release -p sigil-desktop -- --data-dir F:\temp\codex\sigilwright-native-dev
```

`Cargo.lock` 固定依赖。`baseline.json` 固定网页源码提交和夹具 SHA-256；`scripts/capture-baseline.mjs` 检查网页源码后重新导出交换文件。`crates/sigil-core/tests/*generate.mjs` 与 `export_*oracle.mjs` 直接执行真实 TypeScript 定义生成对照数据。

M2 验证清单位于 `reports/m2-validation.json`，包含本地测试计数、release 数学 gate、代码散列、各对照夹具散列和剩余产品范围。`scripts/capture-core-evidence.mjs` 在完成验证命令后整理对应日志。数学内核与排序的来源及许可分别随代码和 `THIRD_PARTY_NUMBERS.md` 保留。

```powershell
node native/scripts/capture-baseline.mjs
cargo run --manifest-path native/Cargo.toml --release -p sigil-tools -- bench native/fixtures/nested.swdp 20
cargo run --manifest-path native/Cargo.toml --release -p sigil-tools -- fresh-chain native/fixtures/triangle.swd 60
cargo run --manifest-path native/Cargo.toml --release -p sigil-tools -- physical native/fixtures/flower.json
cargo run --manifest-path native/Cargo.toml --release -p sigil-tools -- ley 地脉请求.json
powershell -NoProfile -File native/scripts/build.ps1
```

`bench` 测显示路径生成，报告单列测量边界；完整几何规则、经济与帧时间各有独立基准。图形冒烟使用 `WGPU_BACKEND=dx12`／`vulkan`，配合 `--import FILE --smoke-frames 45 --capture OUTPUT.png`，截图完成及保存确认后退出。

`physical FILE [PRECISION]` 输出普通图稿的有效性、支撑、对称、区域与关系，默认精度为新档的 0.12。子阵完整结算由后续有限引用解析器提供。`ley REQUEST.json` 接受 `{ "state": { "pos": {}, "lines": [] }, "points": [], "context": { "tol": 0.003, "maxLines": 4 } }`，其中 point 使用 `{ "id": "n1", "x": 0, "y": 0, "gen": true }`。

## 存储和恢复

同一数据目录采用跨进程独占锁。SQLite 事务保存工作区与内容散列校验的图稿行；原始导入与替换前工作区位于 `originals` 表，保存后均回读核验。退出提交最后修订；写入失败时尝试保留带修订号和时间戳的 `sigilwright.recovery-*.json`。

```powershell
.\sigil-tools.exe backup-list D:\SigilwrightData\sigilwright.sqlite3
.\sigil-tools.exe backup-export D:\SigilwrightData\sigilwright.sqlite3 完整SHA256 D:\恢复档.json
```

导出的原生工作区恢复档可从「导入」再次载入。导出路径采用新建文件方式，已有同名文件会提示错误。
