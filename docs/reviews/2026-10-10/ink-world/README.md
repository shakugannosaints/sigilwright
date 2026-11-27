# 毕业 → ℵ₀ → 墨律流程验证

本次只接入 ℵ₀ 后的染色玩法，不包含 ℵ₁。规则与试验价格见 [设计说明](../../../design/ink-world-v1.md)。未发布到外部环境。

## 浏览器流程

使用 Codex 侧边浏览器操作 `http://127.0.0.1:5187/tests/fixtures/ink-world.html`。夹具使用内存钱包和内存存档，不读写玩家的 localStorage／IndexedDB；重载网页回到临近毕业的状态。没有给测试状态赠送原墨或彩墨。

夹具提供最后一项毕业作品、补足普通材料、推进 60 秒、重新序列化载入以及语言／字体切换按钮。毕业提交、研究支付、绘图、保存、制墨、染色和清洗使用实际游戏逻辑。普通资源筹资等待被跳过，原墨通过实际容器和时钟产生；此次结果不代表完整挂机耗时或玩家所需时间下限。

实际验收步骤与结果：

1. 提交最后毕业课题；弹窗提示新研究，可以继续游玩，没有直接提及无穷。
2. 原研究树五项毕业前置可见，逐项支付；无穷子页仍未开放。
3. 打开“回环探索”已有三角阵，在原工坊执行 `sub did=10 cx=-0.25 cy=0.1 r=0.35 rot=0`，等待解算后保存，触发 ℵ₀ 演出。
4. 研究与钱包重开，绘图权限和作品保留；蓝图出现一个 ℵ₀ 容器和已接入的普通生成阵。容器初始实产 1 原墨/min，右键菜单中的第二个容器不可放置。
5. 在阵律典无穷子页支付原墨研习、四种基础墨和预混墨水研究。每次推进两分钟、实付原墨，提升原墨收集到第 4 级，速率成为 16/min。
6. 放置染墨器／混合器；以真实原墨和元素库存合成炎墨、潮墨、岚墨，再预混汽墨和霆墨，支付其他研究。全部 12 种新研究已实际购买；原墨收集 4 级，其余三种精研各 1 级，未声称全部等级完成。
7. 在旧图上新增半径 0.8 的圆与六边形。选中路径可精细染色，点击路径可自动铺开；预览不扣资源，保存时扣除实际新增彩墨。
8. 验证叠墨改变 RGB，原墨清洗需支付移除总剂量；原墨不足时拒绝保存，旧阵图和钱包不变；撤销无需费用。有色副本库存不足时也被拒绝并显示提示。
9. 最后保存约 8 炎墨、2 潮墨的染色投入；此构筑的生产基数增长，品质 P 保持 1.106。首次 8 炎墨预览显示产出约 2.05e13/s → 5.72e13/s（+179%），继续添入潮墨后约 1.16e14/s。绝对值包含夹具继承的原生阵律权益，仅用于对照同一构筑。
10. 选中子阵显示“编辑子阵内部”和同相／反相选项，没有母阵直接编辑内部颜料的入口；切换关系不会另扣彩墨。
11. 正常导出／导入内存存档后，容器、研究、设备、钱包与染色均恢复；工坊、缩略图及嵌套绘图保留彩色路径。
12. 检查 1280×720 的默认与 150% 字号、390×844 的中英文 150% 字号。染色面板不横向溢出，底部停在导航上方；实际滚动后完整账单可见。

截图核对发现并修复了工坊彩色覆盖层放在屏幕坐标组的问题。完整重新载入后重新走通流程并核对了实际彩色描边，下面的截图取自修复后的版本。

| 截图 | 内容 |
| --- | --- |
| [n0-entry.png](n0-entry.png) | 保存递归阵图触发 ℵ₀ 演出 |
| [ink-research.png](ink-research.png) | 同相／反相等独立墨律研究 |
| [studio-colored.png](studio-colored.png) | 原工坊的染色阵图、子阵显示与实际生产 |
| [desktop-large-font.png](desktop-large-font.png) | 桌面 150% 字号的染色面板 |
| [mobile-large-font.png](mobile-large-font.png) | 中文窄屏大字体，面板避开底部导航 |
| [mobile-en-large-font.png](mobile-en-large-font.png) | 英文窄屏大字体，滚动后的完整保存账单 |

## 自动检查

16 个相关测试文件：**118 通过，1 跳过**。涵盖突破判定与重置、作弊码范围、容器唯一性、弧长与连通流动、精确库存支付、叠墨／清洗／删除／复制／历史恢复／导入、存档、独立生产乘区、母子颜色关系、自动合成与共享处理能力、原研究排列和中英文词条。跳过项为需要外部玩家存档的既有绘图验收。

```powershell
pnpm exec vitest run tests/ink-world.test.ts tests/boundary-disabled.test.ts tests/cheats.test.ts tests/graduation-production.test.ts tests/save.test.ts tests/save-limits.test.ts tests/save-transport.test.ts tests/design-share.test.tsx tests/core-overlap-economy.test.ts tests/sub-inspection.test.ts tests/saved-preview-reuse.test.ts tests/render.test.ts tests/codex-navigation.test.tsx tests/research-layout.test.ts tests/research-costs.test.ts tests/i18n.test.ts
pnpm run manus:build-source
python tools/fonts/subset.py --check
git diff --check
```

最后一处 UI 支付失败提示的兜底之后再次通过生产构建及类型检查。JS gzip 1.04 MiB，预算使用约 51.4%；初始传输 1.87 MiB。字体 1428 字符集合，两套中文字体均无缺失字形；本机字体检查使用已有 `F:/temp/codex/sigilwright-infinity-20261007/python` Brotli 环境，没有新增依赖。

另检查 `tests/background-saves.test.ts`，结果为 22 通过、1 失败：第 32 行的完整往返比较中，既有草稿迁移会补入 `solveEnabled: true`。在未修改基线 `6ac8aa071c6466f13f007f95ddcd1c17b74cf7e4` 的隔离副本上复现同一失败；该项不是本次墨律回归，没有扩展任务修复。上述相关测试通过不代表全仓所有测试通过。

## 尚需校准

原墨基础速率、四条精研的增长价格、颜色空间与衰减公式均是试验参数。尚未进行从真实毕业存档开始、不赠普通材料的整段筹资测试，也未校准长期配色策略和精研回报。当前减色混合是反射率近似，没有接入 Mixbox。自动流动设有复杂度预算，极大法阵应改用选中路径或精细染色。
