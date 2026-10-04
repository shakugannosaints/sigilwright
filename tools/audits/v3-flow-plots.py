"""Plot recorded economic curves and workload; never runs or funds a campaign."""
import argparse
import hashlib
import json
import math
from decimal import Decimal
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties

parser = argparse.ArgumentParser()
parser.add_argument('input', type=Path)
parser.add_argument('output', type=Path)
parser.add_argument('--workload', type=Path)
args = parser.parse_args()
data = args.input.read_bytes()
run = json.loads(data)
workload_bytes = args.workload.read_bytes() if args.workload else None
workload = json.loads(workload_bytes) if workload_bytes else None
if workload and workload.get('input', {}).get('sha256') != hashlib.sha256(data).hexdigest():
    raise ValueError('Workload does not belong to this exact campaign input')
args.output.mkdir(parents=True, exist_ok=True)
font = FontProperties(fname='C:/Windows/Fonts/msyh.ttc')
plt.rcParams.update({'font.family': font.get_name(), 'axes.unicode_minus': False,
                     'svg.fonttype': 'none', 'font.size': 9})
bg, grid, text, gold = '#0b1730', '#2b3b58', '#d5dfed', '#e1bb72'
names = {'mana': '法力', 'insight': '洞见', 'aether': '玄质', 'crown': '冕晶', 'seal': '律印'}
colors = ['#e1bb72', '#65aad7', '#b5a2e4', '#a4c8b2', '#d69ba4']


def exponent(value):
    # Parse before any float conversion: e1000000 is a valid recorded magnitude.
    amount = Decimal(str(value))
    if not amount.is_finite() or amount < 0:
        raise ValueError(f'Invalid recorded economic amount: {value}')
    if not amount:
        return math.nan
    scale = amount.adjusted()
    return scale + math.log10(float(amount.scaleb(-scale)))


def style(ax):
    ax.set_facecolor(bg)
    ax.tick_params(colors=text)
    ax.xaxis.label.set_color(text)
    ax.yaxis.label.set_color(text)
    ax.title.set_color(text)
    for spine in ax.spines.values():
        spine.set_color(grid)
    ax.grid(color=grid, linewidth=.5, alpha=.65)


hours = [row['hours'] for row in run['snapshots']]
if not hours:
    raise ValueError('No recorded checkpoints')
fig, axes = plt.subplots(4, 2, figsize=(15, 11), facecolor=bg, layout='constrained')
series = [('resources', currency) for currency in names] + [('rates', currency) for currency in ['mana', 'insight', 'aether']]
for ax, (kind, currency) in zip(axes.flat, series):
    style(ax)
    values = [exponent(row[kind].get(currency, 0)) for row in run['snapshots']]
    ax.plot(hours, values, lw=1.4, color=colors[list(names).index(currency)])
    ax.set_title(names[currency] + ('库存' if kind == 'resources' else '每秒交付'))
    ax.set(xlabel='实际游戏小时', ylabel='数值的 log10')
    for chapter in run['chapters']:
        ax.axvline(chapter['hours'], color=grid, lw=.7, ls='--')
        ax.text(chapter['hours'], .98, str(chapter['ward']), transform=ax.get_xaxis_transform(),
                color=gold, fontsize=8, va='top')
    ax.set_xlim(run['chapters'][0]['hours'], max(hours[-1], run['hours']))
qualification = '费用训练' if run.get('priceDesign') else '候选费用覆写' if run.get('priceMap') or run.get('tuning') else '固定费用'
if not run.get('freshSave'):
    qualification += '／续档'
if not run.get('ending'):
    qualification += '／局部观察'
fig.suptitle(f"经济 v{run['economyVersion']} · {run['cohort']} · {qualification}", color=gold, fontsize=16)
fig.supxlabel('零库存／零交付留白；曲线来自定时检查点，短暂重置低谷可能落在采样间隔内。绘图耗时另计。', color=text)
fig.savefig(args.output / 'economic-curves.png', dpi=150)
fig.savefig(args.output / 'economic-curves.svg')
plt.close(fig)

if args.workload:
    api = workload.get('apiDecisions', workload)
    estimated = workload if 'apiDecisions' in workload else None
    chapters = api['chapters']
    fig, axes = plt.subplots(1, 2, figsize=(13, 4.8), facecolor=bg, layout='constrained')
    for ax, key, title in zip(axes, ['groupsPerHour', 'entryFiveMinutes'], ['逐章平均手动决策组／小时', '章入口五分钟手动决策组']):
        style(ax)
        x = [c['ward'] for c in chapters]
        ax.bar([n - .16 for n in x], [c[key] for c in chapters], width=.32, color='#65aad7', label='原 API 操作模型')
        if estimated:
            ax.bar([n + .16 for n in x], [c[key] for c in estimated['chapters']], width=.32, color=gold, label='现有批量按钮估算')
        ax.set(title=title, xlabel='章节', ylabel='决策组')
        ax.set_xticks(x)
        legend = ax.legend(facecolor=bg, edgecolor=grid)
        for label in legend.get_texts():
            label.set_color(text)
    fig.suptitle('操作分布 · 自动投资另计', color=gold, fontsize=15)
    fig.supxlabel('不是实测点击数或绘图分钟；批量按钮估算没有重放交错资金顺序，也不包含导航和首次自动化配置。', color=text)
    fig.savefig(args.output / 'manual-workload.png', dpi=150)
    fig.savefig(args.output / 'manual-workload.svg')
    plt.close(fig)

(args.output / 'plot-source.json').write_text(json.dumps({
    'input': str(args.input.resolve()), 'sha256': hashlib.sha256(data).hexdigest(),
    'scriptSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    'qualification': qualification, 'checkpoints': len(hours), 'hours': run['hours'],
    'zeroValues': 'gaps', 'logarithm': 'decimal exponent plus mantissa log10; no float conversion of raw resources',
    'workload': str(args.workload.resolve()) if args.workload else None,
    'workloadSha256': hashlib.sha256(workload_bytes).hexdigest() if workload_bytes else None,
}, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'hours': run['hours'], 'qualification': qualification, 'output': str(args.output)}))
