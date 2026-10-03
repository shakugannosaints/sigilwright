"""Publication artifacts from recorded Decimal logs, without float overflow."""
import csv
from decimal import Decimal
from pathlib import Path
import sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager

font_path = Path('C:/Windows/Fonts/msyh.ttc')
if font_path.exists():
    font_manager.fontManager.addfont(str(font_path))
    plt.rcParams['font.family'] = font_manager.FontProperties(fname=str(font_path)).get_name()
plt.rcParams['axes.unicode_minus'] = False
plt.rcParams['svg.hashsalt'] = 'sigilwright-economy-v2'
labels = {'mana': '魔力', 'insight': '灵感', 'aether': '玄质', 'crown': '冕晶', 'seal': '律印'}

def save_svg(figure, path):
    figure.savefig(path, metadata={'Date': None})
    # Matplotlib leaves spaces at the end of path commands; keep exported XML
    # stable and suitable for the repository's whitespace checks.
    path.write_text('\n'.join(line.rstrip() for line in path.read_text(encoding='utf-8').splitlines()) + '\n', encoding='utf-8')

folder = Path(sys.argv[1])
with (folder / 'data' / 'growth.csv').open(encoding='utf-8') as stream:
    rows = list(csv.DictReader(stream))
fig, axes = plt.subplots(3, 2, figsize=(12, 9), sharex=True, constrained_layout=True)
for ax, resource in zip(axes.flat, ['mana', 'insight', 'aether', 'crown', 'seal']):
    x = [float(r['hours']) for r in rows]
    y = [float(Decimal(r[resource]).max(Decimal(1)).log10()) for r in rows]
    ax.plot(x, y, linewidth=1.5, color='#b48732')
    for chapter in range(2, 7):
        start = next((float(r['hours']) for r in rows if int(r['ward']) == chapter), None)
        if start is not None:
            ax.axvline(start, color='#999999', alpha=.35, linewidth=.8)
    ax.set_title(labels[resource])
    ax.set_ylabel('库存数量的 log10（下限 1）')
    ax.set_xlabel('游戏小时')
    ax.grid(alpha=.2)
axes.flat[-1].axis('off')
axes.flat[-1].text(.02, .85, '熟练策略 / 经济版本 2\n\n绘图即时完成的经济模拟\n固定策略与自动化时钟\n库存下降包含购买和重置\n竖线标记章节交界', va='top')
save_svg(fig, folder / 'growth.svg')
fig.savefig(folder / 'growth.png', dpi=150)

# Income and resets expose growth that stored currency alone conceals.
with (folder / 'data' / 'income.csv').open(encoding='utf-8') as stream:
    income = list(csv.DictReader(stream))
with (folder / 'data' / 'resets.csv').open(encoding='utf-8') as stream:
    resets = list(csv.DictReader(stream))
fig, axes = plt.subplots(2, 2, figsize=(12, 8), constrained_layout=True)
for resource, color in zip(['mana', 'insight', 'aether'], ['#203c62', '#b48732', '#70639c']):
    axes[0, 0].plot([float(r['hours']) for r in income], [float(Decimal(r[resource] or '0').max(Decimal(1)).log10()) for r in income], label=labels[resource], color=color)
axes[0, 0].set_title('实际交付收入'); axes[0, 0].set_ylabel('每秒收入的 log10（下限 1）'); axes[0, 0].legend()
for method, color in [('reforge', '#b48732'), ('ascend', '#203c62'), ('unify', '#70639c')]:
    subset = [r for r in resets if r['type'] == method]
    axes[0, 1].scatter([float(r['seconds']) / 3600 for r in subset], [float(Decimal(r['gain']).max(Decimal(1)).log10()) for r in subset], s=8, alpha=.7, label={'reforge': '重铸', 'ascend': '升阶', 'unify': '归一'}[method], color=color)
axes[0, 1].set_title('实际重置结算'); axes[0, 1].set_ylabel('结算数量的 log10'); axes[0, 1].legend()
subset = [r for r in resets if r['type'] == 'unify' and r['fixedRecoverySeconds']]
axes[1, 0].scatter([float(r['seconds']) / 3600 for r in subset], [float(r['fixedRecoverySeconds']) for r in subset], color='#203c62', s=12)
axes[1, 0].set_title('同构筑与旧投资的恢复'); axes[1, 0].set_ylabel('秒')
with (folder / 'data' / 'pacing.csv').open(encoding='utf-8') as stream:
    pacing = list(csv.DictReader(stream))
for index, kind in enumerate(['purchase', 'ability', 'configuration']):
    xs = sorted({float(r['hours']) for r in pacing if r['kind'] == kind})
    axes[1, 1].scatter(xs, [index] * len(xs), marker='|', s=20, label=kind)
axes[1, 1].set_title('真实成长与配置事件'); axes[1, 1].set_yticks([0, 1, 2], ['有效购买', '能力／认可', '实际配置'])
for ax in axes.flat:
    ax.set_xlabel('游戏小时'); ax.grid(alpha=.2)
save_svg(fig, folder / 'income-resets.svg'); fig.savefig(folder / 'income-resets.png', dpi=150)
