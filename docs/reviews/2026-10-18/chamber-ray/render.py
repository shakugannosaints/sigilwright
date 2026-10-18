"""Render the exact audit geometry and independently check the new triangle boundaries."""
import base64
import hashlib
import json
import math
from pathlib import Path
import sys
import zlib

import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.font_manager import FontProperties
from matplotlib.patches import Circle, Polygon

folder = Path(__file__).resolve().parent
source = Path(sys.argv[1])
fixture = Path(sys.argv[2]) if len(sys.argv) > 2 else folder.parents[3] / 'tests/fixtures/chamber-ray-player-code.txt'
raw = fixture.read_text(encoding='utf-8').strip().split('.', 1)[1]
bundle = json.loads(zlib.decompress(base64.urlsafe_b64decode(raw + '=' * (-len(raw) % 4))))
doc = next(d['doc'] for d in bundle['designs'] if d['id'] == bundle['roots'][0])
shapes = {s['id']: s for s in doc['shapes']}
report = json.loads((source / 'report.json').read_text(encoding='utf-8'))
geometry = json.loads((source / 'full-analysis.json').read_text(encoding='utf-8'))
case = report['passingRaySweep']['losses'][0]


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1])


def cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def intersection(a, u, b, v):
    t = cross(sub(b, a), v) / cross(u, v)
    s = cross(sub(b, a), u) / cross(u, v)
    return (a[0] + t * u[0], a[1] + t * u[1]), t, s


proofs = []
for lost in case['lost']:
    room = lost['roomCandidates'][0]
    core = room['blockers'][0]
    arc_ids = [i for i in core['shapeIds'] if i != case['ray']['id']]
    a, b = [shapes[i]['p'] for i in arc_ids]
    p1 = (a['x1'], a['y1'])
    u = (a['x2'] - a['x1'], a['y2'] - a['y1'])
    p2 = (b['x1'], b['y1'])
    v = (b['x2'] - b['x1'], b['y2'] - b['y1'])
    ray = case['ray']['p']
    origin, direction = (ray['x'], ray['y']), (math.cos(ray['a']), math.sin(ray['a']))
    apex, t, s = intersection(p1, u, p2, v)
    q1, t1, s1 = intersection(origin, direction, p1, u)
    q2, t2, s2 = intersection(origin, direction, p2, v)
    vertices = [apex, q1, q2]
    lengths = [math.dist(vertices[i], vertices[(i + 1) % 3]) for i in range(3)]
    center = [sum(p[i] for p in vertices) / 3 for i in range(2)]
    finite = all(-1e-12 <= x <= 1 + 1e-12 for x in [t, s, s1, s2]) and min(t1, t2) >= 0
    flat = abs(a['h']) <= math.hypot(*u) * 1e-12 and abs(b['h']) <= math.hypot(*v) * 1e-12
    distance = math.dist(center, (room['c']['x'], room['c']['y']))
    assert flat and finite and max(lengths) - min(lengths) < 1e-12
    assert math.dist(center, (core['center']['x'], core['center']['y'])) < 1e-12
    assert distance < room['r'] - geometry['tol']
    proofs.append(dict(lostCore=lost['core']['id'], room=room['id'], sourceArcs=arc_ids,
        arcHeights=[a['h'], b['h']], vertices=vertices, sideLengths=lengths,
        maxSideDifference=max(lengths) - min(lengths), center=center,
        centerDistanceToRoom=distance, strictInsideLimit=room['r'] - geometry['tol'],
        flatArcGeometry=flat, finiteInkCoverage=finite,
        segmentParameters=[t, s, s1, s2], rayParameters=[t1, t2]))

reproductions = []
for entry in report['passingRaySweep']['losses']:
    reproductions.append(dict(target=entry['target'], ray=entry['ray']['p'], chambers=entry['chambers'],
        lost=[dict(core=hit['core']['id'], rooms=[dict(id=r['id'], center=r['c'], radius=r['r'],
            blockers=[dict(id=c['id'], element=c['element'], center=c['center'], sourceIds=c['shapeIds']) for c in r['blockers']])
            for r in hit['roomCandidates']]) for hit in entry['lost']]))
evidence = dict(fixtureSha256=hashlib.sha256(fixture.read_bytes()).hexdigest(),
    context=dict(wardTier=6, capacity=10000, precision=.02, tolerance=geometry['tol'], rules='all mastered'),
    counts=[dict(precision=c['precision'], original=c['full']['chambers'], withoutRays=c['withoutRays']['chambers'],
        withoutRadialInk=c['withoutRadials']['chambers'], onlyRays=c['onlyRays']['chambers']) for c in report['cases']],
    sweep=dict(cases=report['passingRaySweep']['cases'], lossCases=len(reproductions),
        minimum=report['passingRaySweep']['min'], maximum=report['passingRaySweep']['max']),
    reproductions=reproductions, independentTriangleChecks=proofs)
(folder / 'evidence.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

font = FontProperties(fname='C:/Windows/Fonts/msyh.ttc')
plt.rcParams.update({'font.family': font.get_name(), 'text.color': '#e5e9f3', 'axes.titlecolor': '#e5e9f3'})
fig, axes = plt.subplots(1, 2, figsize=(13.4, 7), facecolor='#111727')
for index, ax in enumerate(axes):
    ax.set_facecolor('#111727')
    ax.set_aspect('equal')
    ax.set_xlim(-1.07, 1.07)
    ax.set_ylim(-1.07, 1.07)
    ax.axis('off')
    ax.add_patch(Circle((0, 0), 1, fill=False, color='#626e88', lw=1))
    for shape in geometry['active']:
        for c in shape['geom']['curves']:
            if c['t'] == 'circle':
                ax.add_patch(Circle((c['c']['x'], c['c']['y']), c['r'], fill=False, color='#647089', lw=.5, alpha=.3))
            else:
                a, b = (c['a'], c['b']) if c['t'] == 'seg' else (c['o'], dict(x=c['o']['x'] + c['d']['x'] * 2.5, y=c['o']['y'] + c['d']['y'] * 2.5))
                ax.plot([a['x'], b['x']], [a['y'], b['y']], color='#647089', lw=.5, alpha=.25, clip_on=True)
    for lost in case['lost']:
        room = lost['roomCandidates'][0]
        core = lost['core']
        color = '#f3ce79' if index else '#76d4bd'
        ax.add_patch(Circle((room['c']['x'], room['c']['y']), room['r'], facecolor=color, edgecolor=color, alpha=.3, lw=1.3))
        ax.add_patch(Polygon([(p['x'], p['y']) for p in core['vertices']], fill=False, edgecolor=color, lw=1.3))
        ax.scatter(core['center']['x'], core['center']['y'], s=12, color=color, zorder=7)
    ax.set_title('原图：32 个独室' if not index else '新增射线：30 个独室', fontsize=17, pad=18, fontproperties=font)

ax = axes[1]
ray = case['ray']['p']
origin = (ray['x'], ray['y'])
direction = (math.cos(ray['a']), math.sin(ray['a']))
for proof in proofs:
    ax.add_patch(Polygon(proof['vertices'], facecolor='#b59cff', edgecolor='#b59cff', alpha=.17, lw=1.5))
    ax.scatter(*proof['center'], s=75, marker='+', linewidths=2, color='#c5acff', zorder=9)
    ax.annotate('新炎阵核中心', proof['center'], xytext=(.32 if proof['center'][0] > 0 else -.92, -.57 if proof['center'][1] < 0 else .57),
        color='#c5acff', fontsize=11, fontproperties=font, arrowprops=dict(arrowstyle='-', color='#c5acff', lw=.9))
ax.annotate('', xy=(origin[0] + direction[0] * 1.88, origin[1] + direction[1] * 1.88), xytext=origin,
    arrowprops=dict(arrowstyle='->', color='#ff966b', lw=2.2))
fig.text(.5, .07, '橙线：新增射线    紫色：新形成的等边三角形及阵核中心    金色：失效的两个独室',
    ha='center', fontsize=12, fontproperties=font)
fig.text(.5, .025, '精度 0.02，隙间已掌握。仅高亮本次失效的小圆；大阵核的中心进入圆内，也会破坏独占条件。',
    ha='center', fontsize=11, color='#abb6cb', fontproperties=font)
fig.subplots_adjust(left=.025, right=.975, top=.91, bottom=.14, wspace=.08)
fig.savefig(folder / 'comparison.png', dpi=160, facecolor=fig.get_facecolor())
print(json.dumps(dict(sweep=evidence['sweep'], verifiedTriangles=len(proofs)), ensure_ascii=False))
