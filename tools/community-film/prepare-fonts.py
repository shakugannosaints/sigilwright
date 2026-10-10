"""Subset installed Noto fonts for the film, including contributor names."""
import os
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset

root = Path(__file__).resolve().parent / 'generated'
text = '法阵工学玩家投稿集锦感谢时系柒彩陆芒星小郑三柱幸运星杀戮尖塔还在追我感谢每一位把想象画进法阵的玩家· /0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
licenses = []
for family in ('Sans', 'Serif'):
    source = Path(os.environ.get('SW_FILM_FONT_DIR', 'C:/Windows/Fonts')) / f'Noto{family}SC-VF.ttf'
    font = TTFont(source)
    missing = sorted({c for c in text if ord(c) not in font.getBestCmap()})
    if missing:
        raise ValueError(f'{source}: missing {missing}')
    for entry in font['name'].names:
        if entry.nameID in (0, 13, 14):
            value = entry.toUnicode()
            if value not in licenses:
                licenses.append(value)
    options = subset.Options()
    options.layout_features = ['*']
    sub = subset.Subsetter(options=options)
    sub.populate(text=text)
    sub.subset(font)
    font.save(root / f'Noto{family}SC.film.ttf')
    print(f'Embedded Noto {family}: {len(set(text))} verified characters')
(root / 'FONT-LICENSE.txt').write_text('\n\n'.join(licenses), encoding='utf-8')
