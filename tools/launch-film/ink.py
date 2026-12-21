"""Shared drawing vocabulary. Points are in a centred 1920 × 1080 plane, angles in degrees."""

from contextlib import contextmanager
from functools import lru_cache
from math import cos, radians, sin

import numpy as np
import skia

PAPER, INK, RED, COPPER, TRACE = 0xFFF9F3E7, 0xFF141C28, 0xFFE34525, 0xFFAE622D, 0xFFCCBFA8
NIGHT, GOLD, CYAN, IVORY, BRASS = 0xFF0B0E1A, 0xFFE8C47A, 0xFF6FE3FF, 0xFFFFF0CB, 0xFFB1854C


def mix(a, b, t):
    return a + (b - a) * t


def frac(t, start, end):
    return min(1.0, max(0.0, (t - start) / (end - start)))


def ease(t, start, end):
    x = frac(t, start, end)
    return x * x * (3 - 2 * x)


def sweep(t, start, end):
    x = frac(t, start, end)
    return x * x * x * (10 + x * (6 * x - 15))


def strike(t, start, end):
    return 1 - (1 - frac(t, start, end)) ** 4


def pulse(t, start, length=0.42):
    return sin(3.14159265 * frac(t, start, start + length)) ** 2


def alpha(color, amount):
    return (int((color >> 24) * min(1, max(0, amount))) << 24) | (color & 0xFFFFFF)


def polar(r, degrees):
    a = radians(degrees)
    return r * cos(a), r * sin(a)


def box(x, y, rx, ry=None):
    ry = rx if ry is None else ry
    return skia.Rect.MakeLTRB(x - rx, y - ry, x + rx, y + ry)


@lru_cache(maxsize=2048)
def _paint(color, w):
    p = skia.Paint(Color=color, AntiAlias=True)
    if w:
        p.setStyle(skia.Paint.kStroke_Style)
        p.setStrokeWidth(w)
    return p


class Pen:
    def __init__(self, canvas, scale):
        self.c, self.factor = canvas, scale

    @contextmanager
    def at(self, x=0, y=0, angle=0, zoom=1):
        self.c.save()
        self.c.translate(x, y)
        if angle:
            self.c.rotate(angle)
        if zoom != 1:
            self.c.scale(zoom, zoom)
        before, self.factor = self.factor, self.factor * abs(zoom)
        try:
            yield
        finally:
            self.factor = before
            self.c.restore()

    def p(self, col, w=0):
        if w:
            w = max(w, 0.78 / max(0.01, self.factor))
        return _paint(col, round(w, 3))

    def line(self, a, b, col, w=1.8):
        self.c.drawLine(*a, *b, self.p(col, w))

    def poly(self, xy, col, w=0, closed=True):
        path = skia.Path()
        path.addPoly(xy, closed)
        self.c.drawPath(path, self.p(col, w))

    def rect(self, x, y, rx, ry, col, w=0):
        if rx > 0 and ry > 0:
            self.c.drawRect(box(x, y, rx, ry), self.p(col, w))

    def disc(self, x, y, r, col, w=0):
        if r > 0.01:
            self.c.drawCircle(x, y, r, self.p(col, w))

    def ring(self, r, col, w=2, a=0, arc=360):
        if r <= 0 or abs(arc) < 0.01 or w <= 0:
            return
        if abs(arc) >= 359.999:
            self.disc(0, 0, r, col, w)
        else:
            self.c.drawArc(box(0, 0, r), a, arc, False, self.p(col, w))

    def lozenge(self, x, y, rx, ry, col, w=0):
        self.poly([(x - rx, y), (x, y - ry), (x + rx, y), (x, y + ry)], col, w)

    def star(self, x, y, r, col, w=0):
        # The four sides are real quadrant arcs, sharing the exact cusp positions of act III.
        if r > 0:
            self.c.drawPath(_star(x, y, r), self.p(col, w))

    def ticks(self, r, n, length, col, w=1.6, offset=0, portion=1, major=4):
        path = skia.Path()
        for i in range(round(n * portion)):
            a = offset + 360 * i / n
            path.moveTo(*polar(r, a))
            path.lineTo(*polar(r + (length if i % major == 0 else length * 0.45), a))
        self.c.drawPath(path, self.p(col, w))


def _star(x, y, r):
    path = skia.Path()
    path.moveTo(x, y - r)
    for (dx, dy), a in zip(((r, -r), (r, r), (-r, r), (-r, -r)), (180, 270, 0, 90)):
        path.arcTo(box(x + dx, y + dy, r), a, -90, False)
    path.close()
    return path


# The eight houses and three modes of src/content/inscription/index.ts, centred on (0, 0).
def rune(p, i, h, col, w=None):
    if h < 0.5:
        return
    with p.at(zoom=h / 12):
        weight = 0.68 if w is None else w * 12 / h
        house, mode = divmod(i % 24, 3)
        if house in (0, 1, 2, 3):
            sign = 1 if house in (0, 3) else -1
            p.poly([(0, -2.8 * sign), (3.4, 3 * sign), (-3.4, 3 * sign)], col, weight)
            if house >= 2:
                p.line((-3.4, 0.8 * sign), (3.4, 0.8 * sign), col, weight)
        elif house == 4:
            p.lozenge(0, 0, 3.2, 3.2, col, weight)
        elif house == 5:
            p.ring(3, col, weight)
        elif house == 6:
            for y in (0.4, 3.4):
                p.poly([(-3, y), (0, y - 3), (3, y)], col, weight, False)
        else:
            p.line((-2.3, 0), (2.3, 0), col, weight)
            for x in (-3.3, 3.3):
                p.disc(x, 0, 1, col, weight)
        if mode == 0:
            p.disc(0, -4.75, 0.75, col, weight)
        elif mode == 1:
            p.line((0, -5.2), (0, 5.2), col, weight)
        else:
            p.line((-3.6, 5.2), (3.6, 5.2), col, weight)


def script(p, r, n, size, col, offset, phrase, portion=1):
    for j in range(n):
        k = min(1.0, max(0.0, n * portion - j))
        if k:
            a = offset + 360 * j / n
            with p.at(*polar(r, a), angle=a + 90):
                rune(p, phrase[j % len(phrase)], size * k, col)


@lru_cache(maxsize=2)
def _paper(night, width, height):
    rng = np.random.default_rng(1708)
    noise = rng.normal(0, 1, (384, 384))
    grain = np.empty((384, 384, 4), np.uint8)
    grain[:, :, :3] = (noise[:, :, None] > 0) * 255
    grain[:, :, 3] = np.clip(np.abs(noise) * (3.5 if night else 7.2), 0, 28).astype(np.uint8)
    image = skia.Image.fromarray(grain, colorType=skia.kRGBA_8888_ColorType)
    repeat = skia.TileMode.kRepeat
    layer = skia.Surface(width, height)
    layer.getCanvas().clear(skia.ColorTRANSPARENT)
    layer.getCanvas().drawPaint(skia.Paint(Shader=image.makeShader(repeat, repeat)))
    return layer.makeImageSnapshot()


def finish(c, t):
    # Texture stays fixed in output pixels. No frame-to-frame noise at video compression.
    c.save()
    c.resetMatrix()
    size = c.getBaseLayerSize()
    c.drawImage(_paper(t >= 26, size.width(), size.height()), 0, 0)
    c.restore()
    if 28 < t < 38:
        pos = mix(-1500, 1500, frac(t, 28, 38))
        band = skia.Path()
        band.addPoly(
            [
                (pos + side * 420 - y * 100 / 390, y)
                for side, y in ((-1, -540), (1, -540), (1, 540), (-1, 540))
            ],
            True,
        )
        c.save()
        c.clipPath(band)
        c.drawPaint(
            skia.Paint(
                Shader=skia.GradientShader.MakeLinear(
                    [(pos - 390, -100), (pos + 390, 100)], [0x00FFE2AA, 0x50FFE2AA, 0x00FFE2AA]
                ),
                BlendMode=skia.BlendMode.kOverlay,
            )
        )
        c.restore()
