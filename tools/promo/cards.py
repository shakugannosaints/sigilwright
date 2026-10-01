"""Trailer overlays: caption bands (transparent PNG) and the end card, in the game's palette."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import subprocess

W, H = 1920, 1080
GOLD = (232, 196, 122)
INK = (237, 231, 216)
BG = (11, 14, 26)
F = '/usr/share/fonts/opentype/noto/'
serif = lambda w, s: ImageFont.truetype(F + f'NotoSerifCJK-{w}.ttc', s, index=2)  # index 2 = SC

def spaced(draw, xy, text, font, fill, track=0, anchor='center'):
    widths = [draw.textlength(c, font=font) for c in text]
    total = sum(widths) + track * (len(text) - 1)
    x = xy[0] - total / 2 if anchor == 'center' else xy[0]
    for c, w in zip(text, widths):
        draw.text((x, xy[1]), c, font=font, fill=fill, anchor='lm')
        x += w + track

def caption(name, cn, en):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    band = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    top = 760
    for y in range(top, H):
        a = min(1, (y - top) / 200) ** 1.4
        bd.line([(0, y), (W, y)], fill=BG + (int(235 * a),))
    im.alpha_composite(band)
    d = ImageDraw.Draw(im)
    spaced(d, (W / 2, 918), en, serif('Regular', 17), GOLD + (200,), track=7)
    # hairline rule either side of the eyebrow
    d.line([(W / 2 - 330, 918), (W / 2 - 230, 918)], fill=GOLD + (110,), width=1)
    d.line([(W / 2 + 230, 918), (W / 2 + 330, 918)], fill=GOLD + (110,), width=1)
    spaced(d, (W / 2, 975), cn, serif('Medium', 46), INK + (255,), track=10)
    im.save(f'/home/ubuntu/promo/cards/{name}.png')

CAPS = [
    ('c1', '画下的每一笔，都是乘区', 'GEOMETRY IS THE MULTIPLIER'),
    ('c2', '为法阵书写铭文', 'INSCRIBE THE RING'),
    ('c3', '连接阵图，汇流成脉', 'WIRE THE BLUEPRINT'),
    ('c4', '地脉 · 图录 · 星图', 'SIX CHAPTERS TO UNFOLD'),
    ('c5', '每一种构图，都是一次发现', 'EVERY FIGURE A DISCOVERY'),
]
for c in CAPS:
    caption(*c)

# End card: the real title screen (emblem, name, tagline) above a clean call to action.
subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', '8', '-i', '/home/ubuntu/promo/clips/title.mp4', '-frames:v', '1', '/home/ubuntu/promo/cards/title_frame.png'], check=True)
src = Image.open('/home/ubuntu/promo/cards/title_frame.png').convert('RGB')
end = Image.new('RGB', (W, H), BG)
# soft radial glow similar to the title backdrop
glow = Image.new('L', (W, H), 0)
ImageDraw.Draw(glow).ellipse([W / 2 - 700, 40, W / 2 + 700, 1000], fill=40)
glow = glow.filter(ImageFilter.GaussianBlur(220))
end.paste(Image.new('RGB', (W, H), (26, 32, 58)), mask=glow)
# keep the emblem + name + tagline band, fading its lower edge into the card
cut = 745
part = src.crop((0, 0, W, cut))
mask = Image.new('L', (W, cut), 255)
md = ImageDraw.Draw(mask)
for y in range(cut - 60, cut):
    md.line([(0, y), (W, y)], fill=int(255 * (cut - y) / 60))
end.paste(part, (0, -10), mask)
d = ImageDraw.Draw(end)
d.line([(W / 2 - 60, 790), (W / 2 + 60, 790)], fill=GOLD, width=1)
spaced(d, (W / 2, 836), '浏览器单机 · 即开即玩', serif('Regular', 30), INK, track=8)
spaced(d, (W / 2, 890), 'A GEOMETRIC INCREMENTAL GAME', serif('Regular', 16), GOLD, track=6)
spaced(d, (W / 2, 1010), '支持开发  ifdian.net/a/sigilwright', serif('Regular', 18), (160, 156, 146), track=2)
end.save('/home/ubuntu/promo/cards/end.png')
print('ok')
