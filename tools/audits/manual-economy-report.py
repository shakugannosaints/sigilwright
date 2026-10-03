"""Render the static audit evidence; no campaign ticks, builders or strategy imports."""
import argparse
import csv
import gzip
import hashlib
import json
import math
from decimal import Decimal
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--input', default='F:/temp/codex/sigilwright-manual-economy')
parser.add_argument('--output', default='docs/reviews/2026-10-03/manual-economy-audit')
args = parser.parse_args()
src, out = Path(args.input), Path(args.output)
(out / 'data').mkdir(parents=True, exist_ok=True)
phases = json.loads((src / 'phases.json').read_text(encoding='utf-8'))
bounds = [json.loads((src / name).read_text(encoding='utf-8')) for name in ['chapter6-bound.json', 'chapter6-simple-bound.json']]
checks = json.loads(Path('docs/reviews/2026-10-03/economy-v2/data/acceptance.json').read_text(encoding='utf-8'))
hashes = {name: hashlib.sha256(Path(name).read_bytes()).hexdigest() for name in checks['sourceHashes']}
assert hashes == checks['sourceHashes'], 'The old acceptance engine has changed'
source_hashes = {name: hashlib.sha256(Path(name).read_bytes()).hexdigest() for name in
                 ['tools/audits/manual-economy-model.ts', 'tools/audits/manual-economy.mjs', 'tools/audits/manual-economy-report.py']}
for row in phases:
    data = gzip.decompress((out / 'data/checkpoints' / f'{row["name"]}.txt.gz').read_bytes())
    assert hashlib.sha256(data).hexdigest() == row['sha256']
    row['input'] = f'data/checkpoints/{row["name"]}.txt.gz'
for row, name in zip(bounds, ['chapter6-bound', 'chapter6-simple-bound']):
    row['input'] = 'data/checkpoints/ward6-entry.txt.gz'
    (out / 'data' / f'{name}.json.gz').write_bytes(gzip.compress(json.dumps(row, ensure_ascii=False, indent=2).encode(), mtime=0))
(out / 'data/phases.json.gz').write_bytes(gzip.compress(json.dumps(phases, ensure_ascii=False, indent=2).encode(), mtime=0))
maximum = max([v for row in phases for v in [*row['errors'].values(), *row['chosenErrors'].values()]] +
              [row.get('withLey', {}).get('error', 0) for row in phases] + [row['maxError'] for row in bounds])
summary = {'referenceHead': '8b01f21', 'engineSourcesUnchanged': len(hashes), 'engineHashes': hashes,
           'auditHashes': source_hashes, 'maximumRelativeError': maximum, 'phases': len(phases),
           'originalChapterHours': [2.05, 14.558333333333334, 31.075, 29.175, 52.333333333333336, 52.44166666666666],
           'bounds': [{k: row[k] for k in ['variant', 'economicSeconds', 'decisionClockSeconds', 'purchases', 'grades',
                                          'totalInsightCost', 'initialStocks', 'graduated', 'priorInvestmentsUnchanged', 'maxError']} for row in bounds]}
(out / 'data/summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
with (out / 'data/phases.csv').open('w', encoding='utf-8-sig', newline='') as stream:
    cols = ['name', 'hours', 'ward', 'slots', 'capacity', 'goal', 'main', 'mainAmps', 'aether', 'aetherAmps',
            'baselineSeconds', 'manualSeconds', 'leySeconds'] + [f'{kind}_{res}' for kind in ['base', 'manual', 'ley'] for res in ['mana', 'insight', 'aether']]
    writer = csv.DictWriter(stream, fieldnames=cols); writer.writeheader()
    for row in phases:
        record = {k: row[k] for k in ['name', 'hours', 'ward', 'slots', 'capacity', 'goal', 'baselineSeconds', 'manualSeconds']}
        record.update({k: row['plan'][k] for k in ['main', 'mainAmps', 'aether', 'aetherAmps']})
        record['leySeconds'] = row.get('withLey', {}).get('seconds', '')
        for kind in ['base', 'manual', 'ley']:
            rates = row.get(kind, {}) if kind != 'ley' else row.get('withLey', {}).get('rates', {})
            record.update({f'{kind}_{res}': rates.get(res, '0') for res in ['mana', 'insight', 'aether']})
        writer.writerow(record)

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties
from matplotlib.patches import Circle
font = FontProperties(fname='C:/Windows/Fonts/msyh.ttc')
plt.rcParams['font.family'] = font.get_name()
plt.rcParams['axes.unicode_minus'] = False
bg, gold, blue, lavender, muted = '#0b1730', '#e1bb72', '#65aad7', '#b5a2e4', '#a4b2c8'

def draw(ax, doc, dependencies=None, scale=1, ox=0, oy=0, alpha=.72):
    dependencies = dependencies or {}
    for shape in doc['shapes']:
        prim, p = shape['prim'], shape['p']
        if prim == 'sub':
            child = dependencies.get(f'd{int(p["did"])}')
            if child: draw(ax, child, dependencies, scale*p['r'], ox+scale*p['cx'], oy+scale*p['cy'], alpha*.5)
            continue
        if prim == 'circle':
            ax.add_patch(Circle((ox+scale*p['cx'], oy+scale*p['cy']), scale*p['r'], fill=False, lw=.5, color=gold, alpha=alpha)); continue
        if prim in ['tri', 'pent', 'star']:
            n = {'tri': 3, 'pent': 5}.get(prim, int(p.get('n', 5)))
            k = int(p.get('k', 1)) if prim == 'star' else 1
            points = [(p['cx']+p['R']*math.cos(p['rot']+2*math.pi*(i*k % n)/n),
                       p['cy']+p['R']*math.sin(p['rot']+2*math.pi*(i*k % n)/n)) for i in range(n+1)]
        elif prim == 'ray':
            points = [(p['x'], p['y']), (p['x']+math.cos(p['a']), p['y']+math.sin(p['a']))]
        elif prim == 'itri':
            dx, dy = math.cos(p['rot']), math.sin(p['rot'])
            a = (p['ax'], p['ay']); b = (a[0]+dx*p['h'], a[1]+dy*p['h'])
            points = [a, (b[0]-dy*p['w'], b[1]+dx*p['w']), (b[0]+dy*p['w'], b[1]-dx*p['w']), a]
        elif prim == 'rose':
            n = int(p['n']); k = n if n % 2 else n / 2; half = math.pi / (2*k)
            points = []
            for j in range(n):
                for i in range(49):
                    angle = -half + 2*half*i/48
                    r, a = p['R']*math.cos(k*angle), p['rot']+2*math.pi*j/n+angle
                    points.append((p['cx']+r*math.cos(a), p['cy']+r*math.sin(a)))
        else: raise ValueError(prim)
        ax.plot([ox+scale*x for x,y in points], [oy+scale*y for x,y in points], lw=.6, color=gold, alpha=alpha)

fig, axes = plt.subplots(2, 4, figsize=(15, 8), facecolor=bg)
works = [row for row in bounds[1]['works'] if row['stage'] == 3]
for ax, row in zip(axes.flat, works):
    ax.set_facecolor(bg); draw(ax, row['doc'], bounds[1]['dependencies'])
    ax.add_patch(Circle((0,0), 1, fill=False, lw=.8, color=muted, alpha=.6))
    ax.set(xlim=(-1.07,1.07), ylim=(-1.07,1.07), aspect='equal'); ax.axis('off')
    ax.set_title(f'{row["slot"]+1}. {row["name"]}\nP {row["P"]:.1f} / 方法贡献 {row["methodShare"]:.1%}', color=gold, fontsize=11)
axes.flat[-1].axis('off')
axes.flat[-1].text(.03, .9, '全部通过真实作品验收\n\n七项课题 · 21 档认可\n九重图：32 个三线交点\n\n经济倍率不计入品质 P', transform=axes.flat[-1].transAxes, color=muted, va='top', fontsize=13, linespacing=1.7)
fig.suptitle('手工毕业构图：独立设计、真实方法贡献', color=gold, fontsize=20)
fig.tight_layout(rect=(0,0,1,.94)); fig.savefig(out/'hand-built-works.png', dpi=130, facecolor=bg); fig.savefig(out/'hand-built-works.svg', facecolor=bg); plt.close(fig)

names = ['before-ward2','before-ward3','before-ward4','before-ward5','before-ward6','ward6-entry']
selected = [next(row for row in phases if row['name']==name) for name in names]
fig, ax = plt.subplots(figsize=(13, 5.5), facecolor=bg); ax.set_facecolor(bg)
for j, (resource, color) in enumerate([('mana',gold),('insight',blue),('aether',lavender)]):
    values = [float(Decimal(row['gains'][resource]).log10()) if row['gains'][resource] else 0 for row in selected]
    ax.bar([i+(j-1)*.24 for i in range(6)], values, width=.22, color=color, label={'mana':'法力','insight':'洞见','aether':'玄质'}[resource])
ax.set_xticks(range(6), ['I 章末','II 章末','III 章末','IV 章末','V 章末','VI 入口'], color=muted)
ax.set_ylabel('同一经济状态下的收入倍率：log10(手工 / 原配置)', color=muted)
ax.set_title('配额面向研究瓶颈，保留 10% 普通流量产法力；尚未加入手工地脉', color=gold, pad=16)
ax.tick_params(axis='y', colors=muted); ax.spines[['top','right']].set_visible(False)
for spine in ax.spines.values():spine.set_color(muted)
ax.axhline(0,color=muted,lw=.7); ax.grid(axis='y',alpha=.15); ax.set_axisbelow(True)
legend=ax.legend(facecolor=bg,edgecolor=muted); [t.set_color(muted) for t in legend.get_texts()]
fig.tight_layout(); fig.savefig(out/'income-comparison.png', dpi=130, facecolor=bg); fig.savefig(out/'income-comparison.svg', facecolor=bg); plt.close(fig)
for path in out.glob('*.svg'):
    path.write_text('\n'.join(line.rstrip() for line in path.read_text(encoding='utf-8').splitlines()) + '\n', encoding='utf-8')
print(json.dumps({'phases': len(phases), 'maximumRelativeError': maximum, 'engineHashesVerified': len(hashes)}, ensure_ascii=False))
