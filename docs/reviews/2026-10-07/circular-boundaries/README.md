# 圆弧边界与定宽判定

定宽此前只读取 `geom.arc`，即使所需短弧已经存在于完整圆中，或由相同的采样线段拼成，也不能取得证明。流线、太极以及部分圆形拾遗同样保留了绘制工具限制。

修复将圆弧证明放入共用轮廓索引。完整圆可提供其中所需短弧；反向、分段圆弧及相同采样边都按连续圆弧结算。采样边再次细分时保留原角点并补充连续直线覆盖，避免把弦中点误当成圆上的采样点。闭合圆弧同时提供圆关系证据，覆盖外接圆、内切圆、同心、独室／交融及圆形拾遗的现有消费者；太极和同心环技法改读同一证据。规则及拾遗高亮回到实际来源。

几何接受范围限于实际有效描边：圆弧元数据必须被实际边完整覆盖；普通线段须给出至少四个同圆采样点，单步转角不超过 5°。弦、相反方向的补弧、不完整描边及大于 `INK_EPS=1e-6` 的内部缺口不能提供缺失短弧。辅助线、界外图元和精度以下图元仍被排除；拼接出来的界环副本不能变成另一个圆参与同心计数或拾遗发现。倍率、笔画成本、阵核生产许可、界环及研究门槛保持原规则。子阵外环继续提供圆关系，但不同引用体保持独立身份，也不授予普通圆的直接来源资格。

原报告分享码保存于 `tests/fixtures/width-player-code.txt`，解包后共有 179 个图元。修复后该图仍不触发定宽：它没有在有效奇数正多边形阵核的各顶点提供所需支持圆弧。修复针对真实的绘制方式遗漏，不给此图额外授予定宽。

相关回归在 `tests/circular-boundaries.test.ts`，包含原玩家图、完整圆、反向与分段圆弧、采样边和再次细分、旋转／平移／镜像、缺弧及微小缺口、精度与层级门槛、去重、圆关系／流线倍率、太极、同心环、天眼、子阵身份、可变实际描边及 Worker 传输。

直接验证：

```powershell
pnpm exec vitest run tests/circular-boundaries.test.ts tests/chapter4.test.ts tests/curios.test.ts tests/named-progress.test.ts tests/geometry-parity.test.ts tests/boundary-entities.test.ts tests/core-geometry-relations.test.ts tests/round3.test.ts --maxWorkers=2
pnpm run manus:build-source
```

较宽范围检查还覆盖第二至第六章、完整轮廓身份、共享与引用几何、普通分析。发现两项已有失败，并以仅从 Git HEAD 读取修复前几何文件的独立 Vitest 配置复现同样失败：`tests/chapter3.test.ts:122` 的子阵产出为零，以及 `tests/chapter5.test.ts:134` 的地脉研究等级为零。它们不作为本次圆弧修复的通过项，也未混入修复范围。
