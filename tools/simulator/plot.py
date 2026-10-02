"""Publication artifacts from recorded Decimal logs, without float overflow."""
import csv
from decimal import Decimal
from pathlib import Path
import sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

folder = Path(sys.argv[1])
with (folder / 'data' / 'growth.csv').open(encoding='utf-8') as stream:
    rows = list(csv.DictReader(stream))
fig, axes = plt.subplots(3, 2, figsize=(12, 9), sharex=True, constrained_layout=True)
for ax, resource in zip(axes.flat, ['mana', 'insight', 'aether', 'crown', 'seal']):
    x = [float(r['hours']) for r in rows]
    y = [float(Decimal(r[resource]).max(Decimal(1)).log10()) for r in rows]
    ax.plot(x, y, linewidth=1.5, color='#7758a6')
    for chapter in range(2, 7):
        start = next((float(r['hours']) for r in rows if int(r['ward']) == chapter), None)
        if start is not None:
            ax.axvline(start, color='#999999', alpha=.35, linewidth=.8)
    ax.set_title(resource)
    ax.set_ylabel('log10 stored quantity (floor 1)')
    ax.set_xlabel('Game hours')
    ax.grid(alpha=.2)
axes.flat[-1].axis('off')
axes.flat[-1].text(.02, .85, 'Skilled strategy / economy v2\n\nInstant drawing simulation\nFixed decision clock\nDrops include spending and resets\nDotted boundaries mark chapters', va='top')
fig.savefig(folder / 'growth.svg')
fig.savefig(folder / 'growth.png', dpi=150)
