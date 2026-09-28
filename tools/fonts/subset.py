"""Subset the four UI fonts to the glyphs actually used by the game.

Run after changing copy:  python3 tools/fonts/subset.py
Sources live outside the repo (large); outputs go to src/ui/styles/fonts/.
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.environ.get('FONT_SRC', '/home/ubuntu/fontsrc')
OUT = os.path.join(ROOT, 'src/ui/styles/fonts')
os.makedirs(OUT, exist_ok=True)

chars = set(chr(c) for c in range(0x20, 0x7F))
chars |= set('·—–…“”‘’「」『』《》〈〉（）【】、。，：；！？～×÷±≈≤≥→←↑↓√∞πθ°′″²³ⁿ₁₂₃½¼¾％‰•∠△□○◇☆★✓')
dict_ = json.load(open(os.path.join(ROOT, 'src/i18n/zh-CN.json'), encoding='utf8'))
for v in dict_.values():
    chars |= set(v)
for base, _, files in os.walk(os.path.join(ROOT, 'src')):
    for f in files:
        if f.endswith(('.ts', '.tsx')):
            s = open(os.path.join(base, f), encoding='utf8').read()
            chars |= set(ch for ch in s if ord(ch) > 0x7F)
# Chinese number units used by the formatter.
chars |= set('万亿兆京垓秭穰沟涧正载极')
text = ''.join(sorted(chars))
open('/tmp/sw-glyphs.txt', 'w', encoding='utf8').write(text)
print('glyphs:', len(text))

JOBS = [
    ('NotoSansSC.ttf', 'NotoSansSC.subset.woff2', text),
    ('NotoSerifSC.ttf', 'NotoSerifSC.subset.woff2', text),
    ('Cormorant.ttf', 'Cormorant.subset.woff2', ''.join(chr(c) for c in range(0x20, 0x7F)) + '·—–’“”'),
    ('JetBrainsMono.ttf', 'JetBrainsMono.subset.woff2', ''.join(chr(c) for c in range(0x20, 0x7F)) + '·—–×÷±≈≤≥→←↑↓√∞π°′″²³ⁿ₁₂₃∠%'),
]
for src, dst, t in JOBS:
    tf = '/tmp/sw-sub.txt'
    open(tf, 'w', encoding='utf8').write(t)
    cmd = ['pyftsubset', os.path.join(SRC, src), f'--text-file={tf}', '--flavor=woff2', f'--output-file={os.path.join(OUT, dst)}',
           '--layout-features=kern,liga,palt,vpal,tnum,lnum,pnum,ccmp,locl,mark,mkmk', '--no-hinting', '--desubroutinize']
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr, file=sys.stderr); sys.exit(1)
    print(dst, os.path.getsize(os.path.join(OUT, dst)) // 1024, 'KB')
