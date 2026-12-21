"""Bilingual end titles. Canvas units are 1920 × 1080, time is in seconds."""

from functools import lru_cache
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
import skia


_HERE = Path(__file__).resolve().parent
_FONTS = _HERE / "fonts"
if not _FONTS.is_dir():
    _FONTS = _HERE.parents[1] / "src/ui/styles/fonts"


class _Pen(BasePen):
    """Resolve component outlines and implicit quadratic control points."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.path = skia.Path()

    def _moveTo(self, p):
        self.path.moveTo(*p)

    def _lineTo(self, p):
        self.path.lineTo(*p)

    def _curveToOne(self, a, b, c):
        self.path.cubicTo(*a, *b, *c)

    def _qCurveToOne(self, a, b):
        self.path.quadTo(*a, *b)

    def _closePath(self):
        self.path.close()


def _line(text, family, weight, size, spacing, y, kern):
    with TTFont(_FONTS / f"{family}.subset.woff2") as font:
        glyphs = font.getGlyphSet(location={"wght": weight})
        cmap = font.getBestCmap()
        scale = size / font["head"].unitsPerEm
        pen = _Pen(glyphs)
        x = 0
        for i, ch in enumerate(text):
            glyph = glyphs[cmap[ord(ch)]]
            x += kern.get(text[i - 1:i + 1], 0)
            glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
            x += scale * glyph.width + spacing
    box = pen.path.computeTightBounds()
    pen.path.offset(960 - box.centerX(), y - box.centerY())
    return pen.path


@lru_cache(maxsize=2)
def _titles(lang):
    if lang == "zh":
        title = _line("法阵工学", "NotoSerifSC", 560, 214, 35, 463, {})
        sub = _line("Steam 现已发售", "NotoSansSC", 495, 56, 4, 671, {"m ": 9, " 现": 3})
    elif lang == "en":
        title = _line("Sigilwright", "Cormorant", 590, 214, 2, 466, {"lw": -5, "ri": -3})
        sub = _line("Available Now on Steam", "NotoSansSC", 480, 53, 2, 671, {"Av": -3})
    else:
        raise ValueError(f"Unknown language {lang!r}")
    return title, sub


def _ease(u):
    u = max(0, min(1, u))
    return u * u * (3 - 2 * u)


def _diamond(x, y, rx, ry):
    p = skia.Path()
    p.moveTo(x - rx, y)
    p.lineTo(x, y - ry)
    p.lineTo(x + rx, y)
    p.lineTo(x, y + ry)
    p.close()
    return p


def draw(canvas, t, lang):
    if t <= 38.5:
        return
    title, sub = _titles(lang)
    gold = skia.Paint(AntiAlias=True)
    gold.setShader(skia.GradientShader.MakeLinear(
        [(932, 349), (988, 577)],
        [0xFFE8C581, 0xFFFFEDBF, 0xFFECC981, 0xFFD8AA65],
        [0, 0.34, 0.62, 1],
    ))
    # Two opposing cuts trace the widest part of the title first.
    u = _ease((t - 38.5) / 0.65)
    if u < 1:
        cut = _diamond(960, 464, 575 * u, 1080 * u)
        canvas.save()
        canvas.clipPath(cut, doAntiAlias=True)
        canvas.drawPath(title, gold)
        canvas.clipPath(title, doAntiAlias=True)
        canvas.drawPath(cut, skia.Paint(
            Style=skia.Paint.kStroke_Style, StrokeWidth=36,
            AntiAlias=True, Color=0xDFFFFAE2,
        ))
        canvas.restore()
    else:
        canvas.drawPath(title, gold)

    v = _ease((t - 39.25) / 0.46)
    if v == 0:
        return
    inset = sub.computeTightBounds().width() / 2 + 49
    rule = skia.Paint(AntiAlias=True, Color=0xFFDCBD80, StrokeWidth=1.6)
    pin = skia.Paint(AntiAlias=True, Color=0xFFABEDFA)
    for side in (-1, 1):
        x = 960 + side * inset
        canvas.drawLine(x, 671, x + side * 89 * v, 671, rule)
        canvas.drawPath(_diamond(x, 671, 6 * v, 6 * v), pin)
    w = _ease((t - 39.34) / 0.44)
    ivory = skia.Paint(AntiAlias=True, Color=0xFFF2EDDD)
    ivory.setAlphaf(w)
    canvas.save()
    canvas.translate(0, 11 * (1 - w))
    canvas.drawPath(sub, ivory)
    canvas.restore()
