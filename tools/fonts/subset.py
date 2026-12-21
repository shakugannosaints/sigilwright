"""Subset the UI fonts to the glyphs used by the game.

Requires fonttools[woff]. Run after changing copy:
  python tools/fonts/subset.py --font-src <full-font-directory>
  python tools/fonts/subset.py --check
Sources live outside the repo (large); outputs go to src/ui/styles/fonts/.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--font-src', default=os.environ.get('FONT_SRC'), help='Directory containing full source TTF fonts')
font_keys = ['sans', 'serif', 'latin', 'mono', 'ja-sans', 'ja-serif', 'ru-sans', 'ru-serif']
parser.add_argument('--fonts', nargs='+', choices=font_keys, default=font_keys)
parser.add_argument('--check', action='store_true', help='Check locale glyph coverage without changing fonts')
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
localized_source = set()
for base, _, files in os.walk(os.path.join(ROOT, 'src')):
    for f in files:
        if f.endswith(('.ts', '.tsx')):
            with open(os.path.join(base, f), encoding='utf8') as source:
                for line in source:
                    selected = localized_source if any('\u3040' <= ch <= '\u30ff' for ch in line) else chars
                    selected.update(ch for ch in line if ord(ch) > 0x7F)
# Chinese number units used by the formatter.
chars |= set('万亿兆京垓秭穰沟涧正载极')
text = ''.join(sorted(chars))
print('glyphs:', len(text))

def catalog_chars(paths):
    result = set()
    for path in paths:
        with open(os.path.join(ROOT, path), encoding='utf8') as source:
            for value in json.load(source).values():
                result.update(value)
    return result


def ja_char(ch):
    return '\u3040' <= ch <= '\u30ff' or '\u3400' <= ch <= '\u9fff'


ja = set(chr(cp) for cp in range(0x20, 0x7f)) | set('々〆〇ー・、。！？［］「」『』【】（）〜～：；…−·%')
if {'ja-sans', 'ja-serif'} & set(args.fonts):
    ja |= catalog_chars(['src/i18n/ja-JP.json', 'src/ui/title/releases.ja.json'])
    # Inline strings from different locales may share the same source line.
    ja_required = {ch for ch in ja if ja_char(ch)}
    ja_required |= {ch for ch in localized_source if '\u3040' <= ch <= '\u30ff'}
    ja |= {ch for ch in localized_source if ja_char(ch)}
    ja |= {chr(cp) for cp in range(0x3041, 0x3100) if chr(cp).isalpha()}
else:
    ja_required = set()
ru = {chr(cp) for cp in range(0x0400, 0x0530)}
ru_required = set('АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя')
if {'ru-sans', 'ru-serif'} & set(args.fonts):
    ru_required |= {ch for ch in catalog_chars(['src/i18n/ru-RU.json', 'src/ui/title/releases.ru.json']) if ch in ru}

if args.check:
    from fontTools.ttLib import TTFont
    zh_required = {ch for ch in chars if '\u3400' <= ch <= '\u9fff'}
    checks = [
        ('sans', 'NotoSansSC.subset.woff2', zh_required),
        ('serif', 'NotoSerifSC.subset.woff2', zh_required),
        ('ja-sans', 'NotoSansJP.subset.woff2', ja_required),
        ('ja-serif', 'NotoSerifJP.subset.woff2', ja_required),
        ('ru-sans', 'NotoSansJP.cyrillic.woff2', ru_required),
        ('ru-serif', 'NotoSerifJP.cyrillic.woff2', ru_required),
    ]
    failed = False
    for key, name, required in checks:
        if key not in args.fonts:
            continue
        with TTFont(os.path.join(OUT, name)) as font:
            missing = {ord(ch) for ch in required} - font.getBestCmap().keys()
        print(name, 'missing locale glyphs:', len(missing))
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
JOBS += [
    ('NotoSansJP.ttf', 'NotoSansJP.subset.woff2', ''.join(sorted(ja))),
    ('NotoSerifJP.ttf', 'NotoSerifJP.subset.woff2', ''.join(sorted(ja))),
    ('NotoSansJP.ttf', 'NotoSansJP.cyrillic.woff2', ''.join(sorted(ru))),
    ('NotoSerifJP.ttf', 'NotoSerifJP.cyrillic.woff2', ''.join(sorted(ru))),
]

scratch = os.environ.get('FONT_TEMP', 'F:/temp/codex' if os.name == 'nt' else tempfile.gettempdir())
os.makedirs(scratch, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='sw-fonts-', dir=scratch) as tmp:
    from fontTools.ttLib import TTFont
    for key, (src, dst, t) in zip(font_keys, JOBS):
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
