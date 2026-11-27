"""Flat inks, paths and the native Sigilwright geometry used by the camera."""

from functools import lru_cache
import json
from math import cos, sin, pi, radians, degrees
from pathlib import Path

import numpy as np
import skia

W, H = 1600, 900
BLUE, DEEP, NIGHT = 0x293AC4, 0x1B277F, 0x151638
RED, RUST, PINK = 0xFF4B33, 0xBF332C, 0xFF8260
YELLOW, GOLD, MILK = 0xFFDA32, 0xE8C47A, 0xF7ECD5
VIOLET, PERI = 0x6754CA, 0x8994E5
TAU = 2 * pi
ASSETS = Path(__file__).with_name("assets")


def unit(x):
    return min(1.0, max(0.0, x))


def ramp(x, a, b):
    return unit((x - a) / (b - a))


def ease(x, a, b):
    t = ramp(x, a, b)
    return t * t * (3 - 2 * t)


def out(x, a, b):
    return 1 - (1 - ramp(x, a, b)) ** 3


def mix(a, b, t):
    return a + (b - a) * t


def tint(c1, c2, t):
    return sum(
        round(mix((c1 >> shift) & 255, (c2 >> shift) & 255, t)) << shift for shift in (16, 8, 0)
    )


@lru_cache(maxsize=2048)
def _paint(color, alpha, width):
    p = skia.Paint(Color=(alpha << 24) | color, AntiAlias=True)
    if width:
        p.setStyle(skia.Paint.kStroke_Style)
        p.setStrokeWidth(width)
        p.setStrokeJoin(skia.Paint.kRound_Join)
    return p


def ink(color, alpha=255, width=0):
    return _paint(color, min(255, max(0, round(alpha))), round(width, 3))


def box(c, x, y, w, h, color, alpha=255):
    c.drawRect(skia.Rect.MakeXYWH(x, y, w, h), ink(color, alpha))


def line(c, x, y, xx, yy, color, width=1, alpha=255):
    c.drawLine(x, y, xx, yy, ink(color, alpha, width))


def circle(c, x, y, r, color, width=0, alpha=255):
    if r > 0:
        c.drawCircle(x, y, r, ink(color, alpha, width))


def arc(c, x, y, r, start, sweep, color, width=1, alpha=255):
    if r > 0 and sweep > 0.02:
        c.drawArc(
            skia.Rect.MakeXYWH(x - r, y - r, 2 * r, 2 * r),
            start,
            sweep,
            False,
            ink(color, alpha, width),
        )


def path(points, close=True):
    p = skia.Path()
    p.addPoly(list(points), close)
    return p


def poly(c, points, color, width=0, alpha=255):
    c.drawPath(path(points), ink(color, alpha, width))


def radial(x, y, r, angle):
    a = radians(angle)
    return x + r * cos(a), y + r * sin(a)


def regular(x, y, radius, count, angle=-90):
    return [radial(x, y, radius, angle + i * 360 / count) for i in range(count)]


def disk_path(x, y, radius):
    p = skia.Path()
    p.addCircle(x, y, radius)
    return p


def ellipse_clip(c, x, y, rx, ry):
    p = skia.Path()
    p.addOval(skia.Rect.MakeXYWH(x - rx, y - ry, 2 * rx, 2 * ry))
    c.clipPath(p, True)


def ticks(c, x, y, radius, count, angle, color, length, alpha=255, width=1.2, span=360):
    p = skia.Path()
    for i in range(count):
        a = angle + i * span / count
        p.moveTo(*radial(x, y, radius, a))
        p.lineTo(*radial(x, y, radius + (length if i % 4 == 0 else 0.45 * length), a))
    c.drawPath(p, ink(color, alpha, width))


def hatch(c, x, y, length, height, step, color, width=1.2, alpha=255):
    p = skia.Path()
    for i in range(int(length / step)):
        p.moveTo(x + i * step, y)
        p.lineTo(x + i * step + height * 0.55, y - height)
    c.drawPath(p, ink(color, alpha, width))


def svg(c, name, x, y, width):
    dom, original = SVGS[name]
    c.save()
    c.translate(x, y)
    c.scale(width / original, width / original)
    dom.render(c)
    c.restore()


def shapes(name):
    return json.loads((ASSETS / f"{name}.json").read_text("utf-8"))["doc"]["shapes"]


SVGS = {
    name: (skia.SVGDOM.MakeFromStream(skia.FILEStream(str(ASSETS / f"{name}.svg"))), width)
    for name, width in [("emblem", 400), ("inscription", 1000), ("wordmark", 610)]
}

WIND = shapes("wind")
FIRE = shapes("fire")
PORTS = [(s["p"]["cx"], -s["p"]["cy"], s["p"]["r"]) for s in WIND if s["prim"] == "circle"]
WIND_LINES, WIND_RAYS = skia.Path(), skia.Path()
for shape in WIND:
    p = shape["p"]
    if shape["prim"] == "segment":
        WIND_LINES.moveTo(p["x1"] * 300, -p["y1"] * 300)
        WIND_LINES.lineTo(p["x2"] * 300, -p["y2"] * 300)
    elif shape["prim"] == "ray":
        WIND_RAYS.moveTo(p["x"] * 300, -p["y"] * 300)
        WIND_RAYS.lineTo(cos(p["a"]) * 332, -sin(p["a"]) * 332)


def wind(c, x, y, radius, quiet=False, sweep=None):
    c.save()
    c.translate(x, y)
    c.scale(radius / 300, radius / 300)
    main, secondary, pin = (NIGHT, DEEP, RED) if quiet else (MILK, PERI, YELLOW)
    circle(c, 0, 0, 300, main, 2.75 if quiet else 2.2)
    circle(c, 0, 0, 305, secondary, 0.85, 130)
    c.drawPath(WIND_RAYS, ink(secondary, 203, 1.85 if quiet else 1.45))
    for i, (px, py, r) in enumerate(PORTS):
        px, py, r = px * 300, py * 300, r * 300
        circle(c, px, py, r, main, 3.15 if quiet else 2.65)
        arc(c, px, py, r + 4.7, -140 + 45 * i, 90, pin, 1.7)
    c.drawPath(WIND_LINES, ink(main, 255, 2.65))
    ticks(c, 0, 0, 300, 96, -90, main, 7, 160, 0.92)
    if sweep is not None:
        # The sense of rotation follows the native array's anticlockwise order.
        i = int(sweep) % 8
        angle = -90 - 45 * sweep
        line(c, 0, 0, *radial(0, 0, 315, angle), YELLOW, 3.2)
        px, py, r = PORTS[i]
        arc(c, px * 300, py * 300, r * 300 + 1, angle, 240, YELLOW, 4)
        circle(c, *radial(0, 0, 315, angle), 4.8, YELLOW)
    circle(c, 0, 0, 5, pin)
    c.restore()


# Registered native paths, kept in drawing order within each radius.
TRIANGLES, RINGS, RAYS = [], [], []
for shape in FIRE:
    p = shape["p"]
    if shape["prim"] == "tri":
        points = [
            (
                300 * (p["cx"] + p["R"] * cos(p["rot"] + i * TAU / 3)),
                -300 * (p["cy"] + p["R"] * sin(p["rot"] + i * TAU / 3)),
            )
            for i in range(3)
        ]
        TRIANGLES.append((p["R"], path(points)))
    elif shape["prim"] == "circle":
        RINGS.append((300 * p["cx"], -300 * p["cy"], 300 * p["r"]))
    else:
        RAYS.append(-degrees(p["a"]))


def fire_layer(c, layer, keep=1.0, ornament=True):
    limit = 1.22 * keep
    if layer == "ray":
        outer = min(1.05, limit) * 300
        rays, bright = skia.Path(), skia.Path()
        for i, a in enumerate(RAYS):
            target = bright if i % 13 == 0 else rays
            target.moveTo(0, 0)
            target.lineTo(*radial(0, 0, outer, a))
        c.drawPath(rays, ink(GOLD, 132, 0.88))
        c.drawPath(bright, ink(YELLOW, 250, 1.9))
    elif layer == "circle":
        if keep > 0.07:
            for i, (cx, cy, r) in enumerate(RINGS):
                if r <= limit * 300:
                    circle(c, cx, cy, r, PERI if i % 4 else MILK, 1.25 if i % 4 else 1.65, 178)
        if limit >= 1:
            circle(c, 0, 0, 300, MILK, 1.65)
        if ornament and limit > 1.13:
            svg(c, "inscription", -360, -360, 720)
    else:
        for i, (r, triangle) in enumerate(TRIANGLES):
            if r <= limit:
                c.drawPath(
                    triangle,
                    ink(
                        RED if i % 4 != 1 else PINK,
                        220 if r > 0.18 else 152,
                        2.4 if r > 0.47 else 1.12,
                    ),
                )


def color_faces(c, turn, strength=1.0):
    """Twelve printed kites sit between the native outer triangle intersections."""
    for i in range(12):
        a = -90 + 30 * i + turn
        kite = [
            radial(0, 0, r, a + delta)
            for r, delta in [(291, 0), (222, 10.5), (143, 0), (222, -10.5)]
        ]
        poly(c, kite, (RED, 0x5267E7, YELLOW)[i % 3], alpha=255 * strength)
        facet = [kite[0], kite[1], kite[2]]
        poly(c, facet, (RUST, BLUE, 0xD29930)[i % 3], alpha=225 * strength)
        crown = [radial(0, 0, r, a + d) for r, d in [(137, 0), (78, 13), (35, 0), (78, -13)]]
        poly(c, crown, (RED, YELLOW, BLUE)[(i + 1) % 3], alpha=238 * strength)


def paper_shader():
    rng = np.random.default_rng(71024)
    a = np.empty((192, 192, 4), np.uint8)
    a[:, :, :3] = rng.choice([0, 255], (192, 192, 1))
    a[:, :, 3] = rng.integers(0, 10, size=(192, 192), dtype=np.uint8)
    img = skia.Image.fromarray(a, colorType=skia.ColorType.kRGBA_8888_ColorType)
    return skia.Paint(Shader=img.makeShader(skia.TileMode.kRepeat, skia.TileMode.kRepeat))


PAPER = paper_shader()
