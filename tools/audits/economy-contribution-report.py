"""Render the contribution worksheet produced by economy-contribution.mjs."""
import json
import gzip
import math
import os
from pathlib import Path
import sys

output = Path(sys.argv[1] if len(sys.argv) > 1 else 'docs/reviews/2026-10-06/economy-contribution')
def read_result(path):
    with gzip.open(path / 'result.json.gz', 'rt', encoding='utf-8') as stream:
        return json.load(stream)

data = read_result(output)
routes = data['routes']
names = {'ordinary': '普通', 'skilled': '熟练', 'dense': '密集（极限参考）'}
currencies = {'mana': '法力', 'insight': '洞见', 'aether': '玄质'}
groups = {'economy': '全局经济投资及奖励', 'stars': '星图经济效果', 'amplifiers': '增幅阵',
          'subarrays': '子阵额外收益', 'fields': '几何全局阵律', 'inscriptions': '铭文', 'ley': '地脉', 'basic': '基础源阵及局部结构'}
sources = {'ordinaryInvestments': '普通／元素／星炉等生产投资', 'crownInvestments': '冕晶投资',
           'sealInvestments': '律印投资及改写', 'chapter': '章节永久成长', 'works': '作品及认可',
           'research': '研究及工坊', 'stars': '星图', 'named': '名阵', 'trials': '试炼',
           'unityMilestone': '首次归一里程碑', 'other': '冕晶被动共鸣等'}
stages = [('just-sub', '刚获得子阵'), ('chapter3-end', '第三章末'), ('first-unity-funding', '首次归一筹资前'),
          ('ward5', '第五章入口'), ('ward6', '第六章入口'), ('work6', '毕业后')]
phase_data = {key: data if key == 'work6' else read_result(output / key) for key, _ in stages}
assert all(x['source'] == data['source'] and x['sourceSHA256'] == data['sourceSHA256'] for x in phase_data.values())
assert all(x['economyVersion'] == 10 for x in phase_data.values())


def table(headers, rows):
    return '\n'.join(['| ' + ' | '.join(headers) + ' |', '| ' + ' | '.join(['---'] * len(headers)) + ' |']
                     + ['| ' + ' | '.join(str(x) for x in row) + ' |' for row in rows]) + '\n'


def sci(x):
    # Display only; stored arithmetic and all comparisons retain Decimal strings.
    value = float(x)
    return f'{value:.3g}' if 0.01 <= abs(value) < 10000 else f'{value:.3e}'.replace('e+', 'e')


def contribution(row, currency, group):
    a = row['coalitions'][currency]['attribution']
    return a['baseline']['percent'] if group == 'basic' else a['parts'][group]['percent']


all_rows = [row for phase in phase_data.values() for row in phase['routes']]
max_error = max(v for row in all_rows for v in row['independentErrors'].values())
max_reconstruction = max(a['attribution']['reconstructionError'] for row in all_rows for a in row['coalitions'].values())
for row in all_rows:
    assert row['resourcesAndClockUnchanged']
    for currency in currencies:
        assert math.isclose(sum(contribution(row, currency, g) for g in groups), 100, abs_tol=1e-8)
        assert len(row['coalitions'][currency]['rates']) == 128
        assert all(math.isfinite(v['decades']) for v in row['coalitions'][currency]['attribution']['parts'].values())
assert max_error < 1e-8 and max_reconstruction < 1e-8
assert all(row['historical']['manaLedgerRelativeError'] < 1e-8 for row in routes)

text = [f'''# 三条参考路线经济贡献核验

分析源码：`{data['source']}`，经济 v{data['economyVersion']}。投入及构筑来自经济 v9 的三条无注资毕业轨迹，迁移后用当前正式游戏规则静态重算。**没有重新执行 v10 新档通关；下列历史累计所得和等待时间不作为当前版本节奏验收。** I～II 是共享的普通前缀，密集参考不是全程极限下界。

计算覆盖 18 个真实付费检查点、54 个币种配置，每个配置穷举 128 组模块组合；绘图不作新搜索，只在控制器原有源阵／增幅阵之间分配设施位。终局法力和洞见均采用 10 个源阵加 10 个增幅段；玄质为 7 个源阵加 13 个增幅段，设施预算均为 20。

## 1. 终局产出能力：数量级归因

对 `log10(1 + 每秒收入 / (1资源/秒))` 做七组 Shapley 归因：对某组在所有加入顺序中的边际变化取平均，交互收益平均分配。基础值加七组贡献严格复原全系统值，各列百分比合计 100%。这里分配的是**数量级**，不是逐枚货币或游戏时长。

子阵关闭时直接使用该参考构筑可到达的无子阵底层源阵；若为没有可达叶子的回环，则用母体局部图形作为替代。这衡量嵌套相对于直接布置底层源阵的额外收益，不是把母体删到零产出。基础项包含该源阵及局部结构的固有效果。

关闭全局经济或星图时只去掉经济、系数调节和铭文强度效果，保留槽位、承载预算、精度、已掌握能力、子阵／串联解锁。因此星图列衡量已有构筑中的经济效果，**不分摊能力解锁和绘图预算的前置价值**。几何全局阵律单列；铭文在引用的整个图形程序中移除；地脉同时移除源阵收益和地镜。
''']
for currency, label in currencies.items():
    text += [f'### {label}\n', table(['来源'] + [names[r['strategy']] for r in routes],
          [[label] + [f'{contribution(r, currency, group):.2f}%' for r in routes] for group, label in groups.items()])]
text += ['实际每秒交付：\n', table(['币种'] + [names[r['strategy']] for r in routes],
          [[label] + [sci(r['currentRates'][currency]) for r in routes] for currency, label in currencies.items()])]
text += ['''全局经济的占比随普通、熟练、密集构筑约为：法力 83.79%／82.48%／79.64%，洞见 83.56%／82.25%／79.38%，玄质 41.80%／39.49%／35.59%。子阵在法力为 8.93%／10.21%／13.10%，玄质升至 29.15%／33.06%／39.15%。玄质更依赖构图与增幅，不能用法力一列代表整个经济。

## 2. 抽去一项：当前依赖度与替代倍率

其他投入、构图和配置固定，只关掉一组，计算完整产出除以关掉后的产出。不同模块的损失重叠，不能相加。增幅“净倍率”另让所有空槽换成源阵，并保留其地脉，计入设施占位代价；其余倍率是固定配置对照。
''', table(['参考', '资源', '增幅净倍率', '子阵相对底层源阵', '星图经济倍率', '几何全局阵律倍率', '铭文倍率', '地脉倍率'],
          [[names[r['strategy']], label] + [sci(r['marginal'][c][g]['factor']) for g in
           ['amplifierOpportunityCost', 'subarrays', 'stars', 'fields', 'inscriptions', 'ley']]
           for c, label in currencies.items() for r in routes])]
text += ['''例如普通法力的增幅净倍率是约 118703，拆掉后的交付只有原产出的约 0.000842%。这个损失率接近 100%，同时它只占约 2.26% 的数量级，二者衡量不同的问题。星图、子阵等也会同时给出接近 100% 的移除损失，不能拿这些损失率画饼图。

## 3. 全局乘区账本：收益究竟买自哪里

以下只核对直接经济乘区，不包括构图、地脉、共鸣 k、增幅吞吐，以及精研对几何系数的调节。法力主炎支路读取 `output.mul × fire.mul × condense.mul`；洞见用 `insight.mul` 替代凝聚；玄质只读取自己的 `aether.mul`。混合元素还各有自己的元素乘区，不能把主炎账本当作整条混合产线的完整公式。普通升级 `u.ink` 的加法项按正式顺序先结算，再折成等效倍率；本组数据中它是唯一的非乘法项。

每个格为“贡献数量级（占该直接乘区账本的百分比）”；贡献 x 个数量级即约 ×10^x。此处百分比以该账本为分母，和上面的全系统归因不能相加。
''']
for currency, label in currencies.items():
    keys = [k for k in sources if any(k in r['directCurrencyLedger'][currency]['sources'] for r in routes)]
    text += [f'### {label}直接乘区\n', table(['来源'] + [names[r['strategy']] for r in routes],
             [[sources[k]] + [f"{r['directCurrencyLedger'][currency]['sources'].get(k, {}).get('decades', 0):.3f}（{r['directCurrencyLedger'][currency]['sources'].get(k, {}).get('percent', 0):.2f}%）" for r in routes] for k in keys]),
             table(['合计'] + [names[r['strategy']] for r in routes],
                   [['数量级'] + [f"{r['directCurrencyLedger'][currency]['totalDecades']:.3f}" for r in routes]])]
text += ['''在主炎法力直接账本中，普通生产投资和冕晶投资合计约 64%；星图只有约 0.67%～0.69%。星图仍有槽位、精度、能力等作用，不能由这一列判定整张星图无用。玄质直接账本中，作品认可占约 36.5%～37.9%，律印投资约 19.8%～22.6%；常规法力／冕晶生产倍率没有直接乘进玄质。

### 高级货币的结晶乘区

当前结算不是给冕晶、律印独立再乘一个最终倍率：先结晶星尘，再从实际下层账本开方／取次幂。

`K = stardust.mul × crown.mul² × seal.mul^(8/3) × 曲线因子² × 地脉因子^(8/3)`

固定本轮法力时，未取整、未扣已领额度的星尘随 K 增长；零下层历史余额的纯输入下，冕晶随 K^0.5、律印随 K^0.375 增长。实际周期包含已结算下层资源与已领额度，因此不能把这些指数直接用于整段历史累计财富。
''', table(['结晶 K 的直接来源'] + [names[r['strategy']] for r in routes],
          [[sources[k]] + [f"{r['resetLedger']['sources'].get(k, {}).get('percent', 0):.2f}%" for r in routes]
           for k in sources if any(k in r['resetLedger']['sources'] for r in routes)]),
         table(['项目'] + [names[r['strategy']] for r in routes],
               [['直接 K 的数量级'] + [f"{r['resetLedger']['totalDecades']:.3f}" for r in routes],
                ['曲线及地脉额外倍率'] + [sci(r['resetLedger']['geometricFactor']) for r in routes]])]
text += ['''这里冕晶投资占结晶数量级约 56%，作品约 29%，星图约 5.6%。这些是重置能力的结构，和星图对法力产出的弱直接倍率应分开评估。

## 4. 子阵输入来源：传递的资源从哪里进入母体

按照 `EconomicSigils` 的本地／引入分支复核本地核心、局部派生、承载和铭文，给出原始发生器向量中本地能量占比。这一口径尚未乘外部经济和增幅。引入占比为 100% 减去本地占比；数值库在二者相差几十个数量级时显示为 100%，表中保留极小的本地比例以免误认绝对为零。
''', table(['参考', '资源通道', '母体本地占比', '引入能量占比'],
          [[names[r['strategy']], label, sci(r['sourceVectors'][c]['channels'][e]['localPercent']) + '%', '约 100%']
           for c, e, label in [('mana', 'fire', '炎核'), ('aether', 'aether', '玄质')]
           for r in routes])]
text += ['''这不是“子阵凭空创造了全部收入”：基础源阵产生能量，嵌套传递和复制它，外部经济再放大。把母体引入切断而保留其原局部几何，与把母体替换成已设计的底层源阵，也不是同一个对照。

## 5. 流程变化：终局比例不能代表每一章

下表沿已付费检查点，使用当前规则重算增幅净倍率。它不是整章加速倍数；每个点只冻结当时的投资、图形和能力。第三章末至毕业，普通法力净倍率从约 6.58e10 降到 1.19e5，普通玄质却从约 1.26e11 升到 3.45e18。投入改变了吞吐条件；最终比例不能倒推前期增幅不重要。
''']
for c, label in [('mana', '法力'), ('aether', '玄质')]:
    text += [f'### {label}增幅净倍率\n', table(['检查点'] + [names[r['strategy']] for r in routes],
          [[title] + [sci(r['marginal'][c]['amplifierOpportunityCost']['factor']) for r in phase_data[key]['routes']]
           for key, title in stages])]
text += ['玄质子阵在数量级归因中的占比变化：\n', table(['检查点'] + [names[r['strategy']] for r in routes],
          [[title] + [f"{contribution(r, 'aether', 'subarrays'):.2f}%" for r in phase_data[key]['routes']] for key, title in stages])]
text += ['''## 6. 全流程实际所得与等待构成：历史 v9

终身账本记录实际获得的法力、星尘、冕晶、律印；不使用已消费后的钱包。三条路线的毕业速度不同，不要求每个累计值都按普通＜熟练＜密集排序。终局能力可以比此前已实际获得的财富更高。
''', table(['累计所得'] + [names[r['strategy']] for r in routes],
          [[label] + [sci(r['historical']['lifetime'][c]) for r in routes]
           for c, label in [('mana', '法力'), ('stardust', '星尘'), ('crown', '冕晶'), ('seal', '律印')]])]
text += ['''洞见、玄质没有独立终身产出字段。专项筹资日志的 `rate × advanced` 分别合计如下；它只统计当时的主筹资币种，不能当作含旁路副产的严格总产出。法力专项积分加开局账本与终身法力完全相符。
''', table(['III～VI 专项交付'] + [names[r['strategy']] for r in routes],
          [[label] + [sci(r['historical']['targetedDeliveredIIItoVI'][c]) for r in routes]
           for c, label in [('insight', '洞见'), ('aether', '玄质')]]),
         'III～VI 专项筹资的时间构成（合计 100%，与模块数量级占比没有可加关系）：\n',
         table(['筹资币种'] + [names[r['strategy']] for r in routes],
               [[label] + [f"{r['historical']['currencyFundingPercent'][c]:.2f}%" for r in routes] for c, label in currencies.items()]
               + [['元素及融合材料'] + [f"{100 - sum(r['historical']['currencyFundingPercent'][c] for c in currencies):.2f}%" for r in routes]])]
text += [f'''普通参考中玄质筹资占 59.74%，熟练参考的主要瓶颈转为洞见（55.60%）。静态倍率的大小和在实际流程中占用的等待不是同一回事。

## 7. 可复现检查与边界

- 18 个状态、54 个完整配置由正式流求解器与独立物理模型交叉核对，最大相对差 {max_error:.3e}。
- 6912 组币种／模块组合的收入均为有限、非负值，数量级归因复原误差最大 {max_reconstruction:.3e}；加法模型验证每一组 Shapley 值等于对应输入。
- 9 项统计乘区及结晶账本重新相乘复原正式 StatSheet；资源和游戏时钟未改变。地脉直接调用纯分析器，避免读取时领取发现奖励。
- 三条历史筹资事件时钟分别等于归档的 III～VI 时长；专项法力积分与终身法力相符。不同货币绝不按绝对数相加。
- **未验证**：精研恢复后的 v10 无注资新档全流程、真人绘图与操作时间、全局最优构筑，以及把能力前置价值划归星图等模块的唯一比例。以上结果不作为这些项目的验收。
- 抽去模块的损失率、乘区账面份额、数量级 Shapley、母体能量来源、历史等待占比各自有不同分母；只能在同一口径内比较。

原始数据：[终局](result.json.gz)，[刚获得子阵](just-sub/result.json.gz)，[第三章末](chapter3-end/result.json.gz)，[首次归一筹资前](first-unity-funding/result.json.gz)，[第五章入口](ward5/result.json.gz)，[第六章入口](ward6/result.json.gz)。数据保留源码与输入 SHA256、全部组合收入、升级来源明细及检验值。

复现：

```powershell
node tools/audits/economy-contribution.mjs docs/reviews/2026-10-06/economy-contribution
# 阶段检查：输出目录另设，checkpoint 支持上面五个阶段及 work6。
node tools/audits/economy-contribution.mjs docs/reviews/2026-10-06/economy-contribution/ward6 --checkpoint=ward6
python tools/audits/economy-contribution-report.py
```

![数量级贡献](contribution.png)
''']
(output / 'README.md').write_text('\n'.join(text), encoding='utf-8')

os.environ.setdefault('MPLCONFIGDIR', 'F:/temp/codex/sigilwright-contribution-v10/matplotlib')
import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib import font_manager
font = font_manager.FontProperties(fname='C:/Windows/Fonts/msyh.ttc')
plt.rcParams.update({'font.family': font.get_name(), 'svg.fonttype': 'path'})
colors = ['#c9a76a', '#7091c4', '#e69a65', '#5bb8ad', '#ac8ebf', '#c382a6', '#84a065', '#d1d7df']
background = '#111e33'
fig, axes = plt.subplots(1, 3, figsize=(15, 6.3), sharey=True, facecolor=background)
keys = list(groups)
for ax, (currency, label) in zip(axes, currencies.items()):
    ax.set_facecolor(background)
    left = [0.] * 3
    for i, group in enumerate(keys):
        values = [contribution(r, currency, group) for r in routes]
        ax.barh(range(3), values, left=left, color=colors[i], height=.5, label=groups[group])
        for row, (x, offset) in enumerate(zip(values, left)):
            if x >= 6:
                ax.text(offset + x / 2, row, f'{x:.1f}%', ha='center', va='center', fontsize=10, color=background)
        left = [a + b for a, b in zip(left, values)]
    ax.set_xlim(0, 100)
    ax.set_xticks([0, 25, 50, 75, 100], ['0%', '25%', '50%', '75%', '100%'])
    ax.tick_params(colors='#d1d7df', labelsize=10, length=0)
    ax.set_title(label, color='#e4c690', fontsize=18, pad=18)
    ax.grid(axis='x', color='#30415a', alpha=.4)
    ax.set_axisbelow(True)
    for spine in ax.spines.values():
        spine.set_visible(False)
axes[0].set_yticks(range(3), ['普通', '熟练', '密集参考'])
axes[0].invert_yaxis()
fig.suptitle('终局经济的数量级贡献', color='#f0d3a3', fontsize=22, y=.96)
fig.text(.5, .065, 'v9 实付状态用 v10 重算 · 七组全部组合平均边际 · 固定已获能力和绘图预算',
         color='#b3c0d1', ha='center', fontsize=11)
handles, labels = axes[0].get_legend_handles_labels()
fig.legend(handles, labels, ncols=4, loc='lower center', bbox_to_anchor=(.5, .11), frameon=False, labelcolor='#d1d7df', fontsize=11)
fig.subplots_adjust(left=.075, right=.975, top=.79, bottom=.31, wspace=.18)
fig.savefig(output / 'contribution.svg', facecolor=background)
svg = output / 'contribution.svg'
svg.write_text('\n'.join(line.rstrip() for line in svg.read_text(encoding='utf-8').splitlines()) + '\n', encoding='utf-8')
fig.savefig(output / 'contribution.png', dpi=140, facecolor=background)
plt.close(fig)
checks = {'source': data['source'], 'economyVersion': data['economyVersion'],
          'checkpoints': len(all_rows), 'configurations': len(all_rows) * 3, 'coalitions': len(all_rows) * 3 * 128,
                  'independentMaxRelativeError': max_error, 'shapleyMaxReconstructionError': max_reconstruction,
                  'resourceAndClockGuards': True, 'statLedgerReconstruction': True, 'historicalManaIntegration': True,
                  'report': str(output / 'README.md')}
(output / 'checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps(checks, ensure_ascii=False))
