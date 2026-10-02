# 技术交接

《法阵工学》是浏览器优先的确定性几何增量游戏。`core/` 管理几何、规则、经济、蓝图和存档；`content/` 通过注册表声明图元及进度；`ui/` 使用 React / Zustand / SVG / React Flow。避免让 UI 纹理、装饰或截图坐标进入核心判定。

- 入口 `src/main.ts`。`ui/runtime.ts` 持有活动 `Game` 并连接经济时钟、存档和 UI 订阅；`studio/studioStore.ts` 是编辑草稿状态。
- 速通暂停由 `store.ts` 按主界面与设置／速通记录／存档管理窗口共同计算，并同步通知 `runtime.setSpeedrunPaused`。运行时初始暂停，进入前台游戏页面后启动；暂停时结算最后一小段前台时间，恢复时重置时钟基准。计时、收益与自动化一起暂停，visibilitychange 也检查该状态。普通存档不受影响；替换存档返回主界面后保持暂停，进入游戏再恢复。仅关闭主界面的设置窗口不能解除暂停。
- 解析与绘图分离：`studio/usePreview.ts` / `preview.worker.ts` 负责后台解析；`sigil/nested.worker.ts` 只读取有限引用 DAG 和矢量路径，负责大阵的可见区域栅格化。
- 工坊预览把主阵几何与铭文结算拆开：`core/sigil/inscription-settle.ts` 接收无铭文的分析结果，复算承载、效率和 derive 阶段，保持与完整 `analyze` 一致。新增 derive 规则或改变结算顺序时须同步检查该路径；`tests/inscription-settle.test.ts` 覆盖普通分析与 Worker 数据传输后的等价结果。
- 铭文 SVG 为独立覆盖层，共用主阵的视图变换；主阵 JSX、吸附索引和子阵位图依赖 `doc.shapes`。`shareDoc` 保留未变化的 shapes 数组引用，不能在铭文编辑时重建该数组，否则几何缓存和位图任务会失效。SVG 事件通过当前回调引用处理，避免保留旧铭文草稿。
- 工坊主体与编辑控件使用 `useEditorState()`，以浅比较排除悬停、高亮、提示和发现覆盖层状态；需要高亮的画布与分析行直接订阅对应字段。避免恢复控件的 `useStudio()` 全状态订阅，否则悬停会联动整个工坊重新渲染。`tests/fixtures/analysis-hover.html` 可检查编辑订阅、解析请求和组件挂载计数。
- 共享法阵绘图参数在 `sigil/appearance.ts`。调整参数须递增外观版本，避免复用旧缓存。工坊与缩略图各自沿用原有透明度；SVG、位图和 Worker 的墨色统一读取 `--gold`。绘图预算与维护入口见 [子阵绘图说明](design/nested-rendering.md)。
- 暗色精密工坊皮肤已撤回，恢复原深蓝／金色外观；复杂子阵分块绘图及之后的功能修复保留。页面和夹具不再加载 `materials.css`，字体继续使用仓库已有子集。
- 存档与设计分享码兼容性由核心保存模块控制。子阵 Worker 只负责绘图，不改变这些格式、节点坐标、端口或游戏规则。
- 归一的地脉发现奖励须先于读取累计冕晶和属性表结算；`PrestigeDef.gain` 的第三参传入地脉倍率，第四章统一结算并取整。`core/math/powerGain.ts` 在整数边界以有理数的四次方比较核对 3/4 次幂，容差只决定是否核对。不要补 epsilon 后直接取整，也不要在调用方再次截断基础收益。拾遗冕晶须同步增加 `life.crownTotal`；升阶清除 IV/V 星位及精研，因此新增冕晶后归一预览仍可能下降。
- 用户反馈连续归一后收益固定 25，目前核心四周期测试和真实星图界面均未复现；需玩家前后存档核对。`tests/fixtures/unity-lifecycle.html` 可验证升阶、完整重购、确认发放与重载，使用内存存储；排查范围与已修复项目见 `docs/reviews/2026-10-02/unity-final-audit.md`。
- `pnpm dev -- --host 127.0.0.1` 启动 Vite；`pnpm typecheck`、相关 Vitest、`pnpm build` 做验证。`build` 会本地组装分享元数据和 OG 文件，不代表发布；外部发布与 push 必须由用户授权。
- `tests/fixtures/*.html` 用于真实浏览器检查。子阵画质与交互夹具使用内存存储，不读写玩家存档。不要在玩家页面直接注入测试状态。
- Windows 优先复用 PATH / `D:\environment` 的工具，一次性中间文件放 `F:\temp\codex`。浏览器验证优先使用当前应用浏览器；不可用时先说明再切换方式。
- 极大嵌套图案仍可能需要较长后台细化。编辑轮廓实时更新，内部像素保留上次完成帧；不支持 Worker 的浏览器采用兼容位图。
- 名词浮窗默认停留 320ms 打开，移动超过 6px 重新等待；坐标首次出现时确定。同一解释链由 `Tip` store 的 `ancestors + active` 保留，通过 DOM `data-tip-id` 确定窗内触发项的父窗口；`TipLayer` 统一判断关联窗口与 `tipTransit` 移动通道。鼠标真正访问下层后返回上层才裁剪后代，离开整组延迟关闭；固定窗口独立保留。不要恢复单一 active 替换父窗口或给每层分别设置关闭监听，否则窗内名词展开会误关闭整组。
- 第二至第四章星位坐标分别组成横向交汇、嵌套菱环和旋臂；坐标仅用于显示，点亮条件由原有 `requires` 决定。`stars/Stars.tsx` 的背景刻线与各章布局配套。
- 星图“全部点亮”始终显示，按至少一个可购买星位决定启用；`lightAll` 本身会依次解锁前置和后续星位。选中星图存于 UI 的 `starSky`，切换页面保留、切换存档清除；已锁定的选择回退到当前最新可用星图。
- `chapter2.findInterstices` 与高斯识别一样排除 `geom.arc / geom.curve` 的采样边；只有真实直线参与围核，曲线与直线相交的点仍可作为候选顶点。全曲线图在读取交点表前直接返回，混合图排除仅由曲线产生的交点。恢复采样边扫描会引入错误阵核，并使多条玫瑰线的分析显著变慢。
