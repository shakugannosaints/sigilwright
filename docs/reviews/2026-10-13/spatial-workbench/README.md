# 三维工坊 UI 与编辑体验验收

本轮重新组织三维工坊：左侧为构筑工具，右侧上方为属性／解析，下方为独立滚动的图元列表；手机提供可收起的工具、精确参数、图元、解析页签。引用图元默认显示原作品名，绑定参数可定位来源。沿用现有深色与金色视觉样式。

基础框选、多选、搜索、隐藏、临时独显与编辑锁定直接提供。工作平面能力、绑定构造、空间阵列仍由研究与核心构筑权限控制；本轮不增加研究。

显示偏好独立于几何和生产：H 隐藏选中，Shift＋H 隐藏未选中，Alt＋H 显示全部，/ 进入或退出临时独显。退出独显恢复先前隐藏状态。编辑锁定阻止画布选择与直接编辑，原有绑定仍随来源更新。所有状态随草稿保存，兼容旧 solo 字段。

## 验证

- `node tools/audits/spatial-workbench.mjs http://127.0.0.1:5187 F:/temp/codex/spatial-workbench-audit`：59 项检查通过，浏览器未捕获运行错误，明细见 [report.json](report.json)。使用独立 dimension 夹具和内存存档，不读取或覆盖玩家存档。
- 桌面 1440×900、1024×720 与手机模拟 390×844，中英排版、参数即时可见、工具文字边界、隐藏与独显恢复、编辑锁定、框选、搜索和输入焦点均检查。
- 验证显示操作保持文档与撤销历史引用不变，新增分析／经济 Worker 请求数为 0；数值编辑、名称编辑、G／R／S 提交各产生一条撤销，取消不新增撤销。
- CDP 触摸事件覆盖单指画球、双指导航、取消笔画和手机参数输入。**未进行真实手机或硬件帧率验收**；本轮也不重新声明几何计算性能目标已达成。
- `dimension-save`、`studio-draft`、`spatial-transforms`、`spatial-permissions`、`wiki-reference`：5 个文件 57 项通过；编辑偏好兼容测试包含多图元独显、空独显、过期 ID、编辑锁定和旧 solo。
- 本地化与术语验证通过；最后运行 `i18n`、`localization`、`wiki-reference` 共 18 项通过，之前 `terminology` 检查也通过。
- `node node_modules/typescript/bin/tsc --noEmit` 通过。未运行完整测试集或发布构建。

## 画面

[桌面属性与对象列表](desktop-properties.png) · [英文窄桌面](desktop-english.png) · [手机属性面板](phone-properties.png)。桌面截图在关闭网格与界球后拍摄，这两项默认开启。
