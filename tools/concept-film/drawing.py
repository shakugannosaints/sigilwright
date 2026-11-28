"""Flat inks, paths and the native Sigilwright geometry used by the camera."""

from functools import lru_cache
import json
from math import cos, sin, pi, radians, degrees
from pathlib import Path

import numpy as np
import skia
from timeline import WIND_ATTACK, WIND_NOTES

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


def ticks(c, x, y, radius, count, angle, color, length, alpha=255, width=1.2, span=360):
    p = skia.Path()
    for i in range(count):
        a = angle + i * span / count
        p.moveTo(*radial(x, y, radius, a))
        p.lineTo(*radial(x, y, radius + (length if i % 4 == 0 else 0.45 * length), a))
    c.drawPath(p, ink(color, alpha, width))


def svg(c, name, x, y, width, opacity=1.0):
    dom, original = SVGS[name]
    if opacity <= 0:
        return
    c.save()
    c.translate(x, y)
    c.scale(width / original, width / original)
    if opacity < 1:
        c.saveLayerAlpha(skia.Rect.MakeWH(original, original), round(255 * opacity))
    dom.render(c)
    if opacity < 1:
        c.restore()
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


def wind(c, x, y, radius, quiet=False, sweep=None, sweep_alpha=1.0):
    c.save()
    c.translate(x, y)
    c.scale(radius / 300, radius / 300)
    main, secondary, pin = (NIGHT, DEEP, RED) if quiet else (MILK, PERI, YELLOW)
    circle(c, 0, 0, 300, main, 2.75 if quiet else 2.2)
    circle(c, 0, 0, 305, secondary, 0.85, 130)
    c.drawPath(WIND_RAYS, ink(secondary, 203, 1.85 if quiet else 1.45))
    for i, (px, py, r) in enumerate(PORTS):
        px, py, r = px * 300, py * 300, r * 300
        if sweep is not None:
            age = sweep - i - WIND_ATTACK
            if 0 <= age < 0.82:
                strike = ease(age, 0, 0.055) * (1 - ease(age, 0.10, 0.73)) * sweep_alpha
                echo = ease(age, 0.375, 0.42) * (1 - ease(age, 0.43, 0.82)) * sweep_alpha
                circle(c, px, py, r - 1.8, YELLOW, alpha=215 * strike)
                # The number of etched bands follows the pitch of the struck tine.
                bands = 1 + (WIND_NOTES[i] - min(WIND_NOTES)) // 4
                for j in range(bands):
                    arc(c, px, py, r - 4.2 - j * 3.7, -83 - 45 * i, 152, RUST, 1.8, 218 * strike)
                arc(
                    c,
                    px,
                    py,
                    r + 4 + 9 * ease(age, 0.375, 0.82),
                    -120 - 45 * i,
                    106,
                    GOLD,
                    1.4,
                    166 * echo,
                )
        circle(c, px, py, r, main, 3.15 if quiet else 2.65)
        arc(c, px, py, r + 4.7, -140 + 45 * i, 90, pin, 1.7)
    c.drawPath(WIND_LINES, ink(main, 255, 2.65))
    ticks(c, 0, 0, 300, 96, -90, main, 7, 160, 0.92)
    if sweep is not None:
        # The sense of rotation follows the native array's anticlockwise order.
        clock = max(0, sweep - WIND_ATTACK)
        step = int(clock)
        position = step + ease(clock - step, 0.19, 0.86)
        angle = -90 - 45 * position
        alpha = 255 * sweep_alpha
        line(c, 0, 0, *radial(0, 0, 315, angle), RUST, 4.7, alpha * 0.70)
        line(c, 0, 0, *radial(0, 0, 315, angle), YELLOW, 2.55, alpha)
        nearest = round(position)
        i = nearest % 8
        px, py, r = PORTS[i]
        glow = 1 - ease(abs(position - nearest), 0.10, 0.46)
        arc(c, px * 300, py * 300, r * 300 + 1, angle, 240, YELLOW, 4, alpha * glow)
        circle(c, *radial(0, 0, 315, angle), 4.8, YELLOW, alpha=alpha)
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
        c.drawPath(rays, ink(GOLD, 95, 0.80))
        c.drawPath(bright, ink(YELLOW, 236, 1.75))
    elif layer == "circle":
        if keep > 0.07:
            for i, (cx, cy, r) in enumerate(RINGS):
                if r <= limit * 300:
                    exposure = ease(limit - r / 300, 0, 0.07)
                    main = i in (0, 1, 4, 12)
                    circle(
                        c,
                        cx,
                        cy,
                        r,
                        MILK if main else PERI,
                        1.85 if main else 1.08,
                        (217 if main else 146) * exposure,
                    )
        if limit >= 1:
            circle(c, 0, 0, 300, MILK, 1.65)
        if ornament and limit > 1.08:
            svg(c, "inscription", -360, -360, 720, ornament * ease(limit, 1.08, 1.17))
    else:
        for i, (r, triangle) in enumerate(TRIANGLES):
            if r <= limit:
                scale = ease(r, 0.045, 0.62)
                lead = i in (0, 2)
                width = 2.95 if lead else mix(0.72, 1.7, scale)
                strength = 242 if lead else mix(100, 207, scale)
                color = 0xFF9F73 if lead else (PINK if i % 4 == 1 else RED)
                c.drawPath(
                    triangle,
                    ink(color, strength * ease(limit - r, 0, 0.065), width),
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
        # A short edge on the dark face gives each of the twelve points a readable direction.
        a0 = radial(0, 0, 282, a)
        a1 = radial(0, 0, 230, a + 8.7)
        line(c, *a0, *a1, MILK, 1.5, 173 * strength)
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
