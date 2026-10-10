# 同义术语深入复查

在首轮修订之后，再按中文、英文、源码显示三块审查当前中英文各 3475 个翻译键。相较本轮开始版本，修订中文 171 条、英文 214 条，并增加双方共用的 `glossary.rule.name`。现行界面与说明采用同一套名称；历史公告、已退役研究和旧词搜索别名不作为现行名称。

| 语义 | 统一结果 |
| --- | --- |
| 品质 P | 几何品质 / Geometric quality；工坊、试炼、引导、图录、分享和截图共用数值格式 |
| 法阵容量 | 承载 / Capacity；移除绘图预算、图元预算等同义名称 |
| 星图层级 | 星座 / Constellation；导航统一星座 I～V / Constellation I–V |
| 阵核衍生结构 | 衍生阵核、间隙衍生阵核 / Derived core、Interstitial derived core |
| 可重复深化研究 | 精研 / Advanced Research；项目描述采用对应完整名称 |
| 两种交汇研究 | 法阵交汇精研与地脉交汇精研，避免不同机制使用同一项目名 |
| 升级与颜料 | 熔质精炼 / Molten Refinement；熔墨 / Magma ink |
| 增幅阵吞吐 T | 吞吐与吞吐上限共享一个词条和同一份公式 |

浮窗曾按相同中文反查字典键，因此“阵图”会误译成 Artwork，“阵律”会误译成 Codex，“星图”会误译成 Stars。122 个静态词条改为指定名称键与正文键；动态奇物和彩墨词条也明确键名。跨界面名称的回归检查覆盖阵图库、生成阵、增幅阵、阵位、阵位图、图录、承载效率、几何品质等。

品质数值使用 `fmtQuality()`，保留小数精度并遵循玩家选择的数值格式；使用真实试炼与分享组件验证同一个记录显示相同数值。生产速度仍使用产出速度格式。同步更新阶段工程中的承载名称，避免源码静态说明与翻译字典脱节。

验证结果：

- 术语、i18n、localization、glossary、delta：38 项通过；design-share、curio-rewards、named-purchase：38 项通过，共 76 项通过。`pnpm typecheck` 通过。
- `sidebar-bonuses` 的几何品质显示断言已按当前标题与 `P 数值` 格式更新，相关 5 项通过。另 3 项失败在修改前的 HEAD 源码及测试副本中同样存在：已部署地脉倍率预期 1.8 而实际 1.4；增幅倍率预期 3.096 而实际 2.408；蓝图产速断言预期 standard 的 `2Qi/s`，但默认设置为 scientific。没有修改这些经济机制或掩盖失败。未运行全量测试。
- Edge / Playwright 检查中英文 1440×1000 默认字号、390×844 的 1.5 倍字号。真实计算页面打开品质名词浮窗，标题分别为“几何品质”和“Geometric quality”。星座标签及标题在视口内，没有页面错误；修复手机大字号下英文标签、标题越界。

浏览器检查可在 Vite 服务运行时执行 `node tools/audits/terminology.mjs`，默认端口 4184，也可设置 `SIGILWRIGHT_AUDIT_URL`。截图及测量记录位于 [验收目录](2026-10-10/terminology-second/browser.json)。长期维护规则见 [术语规范](../terminology.md)。
