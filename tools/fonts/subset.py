"""Subset the four UI fonts to the glyphs actually used by the game.

Requires fonttools[woff]. Run after changing copy:
  python tools/fonts/subset.py --font-src <full-font-directory>
  python tools/fonts/subset.py --check
Sources live outside the repo (large); outputs go to src/ui/styles/fonts/.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--font-src', default=os.environ.get('FONT_SRC'), help='Directory containing full source TTF fonts')
parser.add_argument('--fonts', nargs='+', choices=['sans', 'serif', 'latin', 'mono'], default=['sans', 'serif', 'latin', 'mono'])
parser.add_argument('--check', action='store_true', help='Check Chinese glyph coverage without changing fonts')
args = parser.parse_args()
SRC = args.font_src
OUT = os.path.join(ROOT, 'src/ui/styles/fonts')
os.makedirs(OUT, exist_ok=True)

chars = set(chr(c) for c in range(0x20, 0x7F))
chars |= set('·—–…“”‘’「」『』《》〈〉（）【】、。，：；！？～×÷±≈≤≥→←↑↓√∞πθ°′″²³ⁿ₁₂₃½¼¾％‰•∠△□○◇☆★✓')
for catalog in ['zh-CN.json', 'en-US.json']:
    dict_ = json.load(open(os.path.join(ROOT, 'src/i18n', catalog), encoding='utf8'))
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
print('glyphs:', len(text))

if args.check:
    from fontTools.ttLib import TTFont
    required = {ord(ch) for ch in chars if 0x3400 <= ord(ch) <= 0x9FFF}
    failed = False
    for name in ['NotoSansSC.subset.woff2', 'NotoSerifSC.subset.woff2']:
        with TTFont(os.path.join(OUT, name)) as font:
            missing = required - font.getBestCmap().keys()
        print(name, 'missing Chinese glyphs:', len(missing))
        if missing:
            print(' '.join(f'U+{cp:04X}' for cp in sorted(missing)))
            failed = True
    sys.exit(1 if failed else 0)
if not SRC:
    parser.error('Provide --font-src or FONT_SRC pointing to full source TTF fonts')

JOBS = [
    ('NotoSansSC.ttf', 'NotoSansSC.subset.woff2', text),
    ('NotoSerifSC.ttf', 'NotoSerifSC.subset.woff2', text),
    ('Cormorant.ttf', 'Cormorant.subset.woff2', ''.join(chr(c) for c in range(0x20, 0x7F)) + '·—–’“”'),
    ('JetBrainsMono.ttf', 'JetBrainsMono.subset.woff2', ''.join(chr(c) for c in range(0x20, 0x7F)) + '·—–×÷±≈≤≥→←↑↓√∞π°′″²³ⁿ₁₂₃∠%'),
]
scratch = os.environ.get('FONT_TEMP', 'F:/temp/codex' if os.name == 'nt' else tempfile.gettempdir())
os.makedirs(scratch, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='sw-fonts-', dir=scratch) as tmp:
    from fontTools.ttLib import TTFont
    for key, (src, dst, t) in zip(['sans', 'serif', 'latin', 'mono'], JOBS):
        if key not in args.fonts:
            continue
        tf = os.path.join(tmp, 'glyphs.txt')
        output = os.path.join(tmp, dst)
        with open(tf, 'w', encoding='utf8') as f:
            f.write(t)
        cmd = [sys.executable, '-m', 'fontTools.subset', os.path.join(SRC, src), f'--text-file={tf}', '--flavor=woff2', f'--output-file={output}',
               '--layout-features=kern,liga,palt,vpal,tnum,lnum,pnum,ccmp,locl,mark,mkmk', '--no-hinting', '--desubroutinize']
        subprocess.run(cmd, check=True)
        with TTFont(os.path.join(SRC, src)) as full, TTFont(output) as subset:
            expected = {ord(ch) for ch in t} & full.getBestCmap().keys()
            missing = expected - subset.getBestCmap().keys()
            if missing:
                raise RuntimeError(f'{dst}: subset dropped {len(missing)} glyphs')
        shutil.copyfile(output, os.path.join(OUT, dst))
        print(dst, os.path.getsize(os.path.join(OUT, dst)) // 1024, 'KB')
