"""The wind ward lends three vertices to the first triangle of the flame plate."""

from math import degrees, sin

import skia

from drawing import (
    W,
    H,
    BLUE,
    DEEP,
    NIGHT,
    RED,
    RUST,
    PINK,
    YELLOW,
    MILK,
    PERI,
    FIRE,
    RINGS,
    arc,
    box,
    circle,
    disk_path,
    ease,
    fire_layer,
    ink,
    line,
    mix,
    out,
    path,
    poly,
    radial,
    ramp,
    regular,
    ticks,
    tint,
    wind,
)
from plates import paper_marks

# The four rotations at the flame plate's largest radius come straight from the design.
_outer = max(s["p"]["R"] for s in FIRE if s["prim"] == "tri")
RADIUS = 300 * _outer
ANGLES = tuple(
    -degrees(s["p"]["rot"]) for s in FIRE if s["prim"] == "tri" and s["p"]["R"] == _outer
)
INRADIUS = min(
    (r for x, y, r in RINGS if abs(x) + abs(y) < 0.01), key=lambda r: abs(r - RADIUS / 2)
)
VERTICES = regular(0, 0, RADIUS, 3, ANGLES[0])
TANGENT = tuple((a + b) / 2 for a, b in zip(VERTICES[0], VERTICES[1]))


def seed(c, b):
    # On the last scanner beat the same ward is still on screen at the same scale.
    dark = ease(b, 51.75, 54.55)
    box(c, 0, 0, W, H, MILK)
    track = ease(b, 51.4, 56.75)
    travel = ease(b, 56.75, 59.15)
    scale = mix(246 / RADIUS, 3.17, track)
    sx = mix(mix(510, 944, track), 189, travel)
    sy = mix(mix(450, 458, track), 715, travel)
    focus = (TANGENT[0] * track, TANGENT[1] * track)
    c.save()
    c.translate(sx, sy)
    c.scale(scale, scale)
    c.translate(-focus[0], -focus[1])
    if dark:
        # A blue impression spreads from the triangle itself into the paper.
        circle(c, 0, 0, 1780 * dark, BLUE)
        arc(c, 0, 0, 1780 * dark + 3, 0, 360, RED, 1.2, 160 * (1 - dark))
    old_ink = 1 - ease(b, 51.6, 54)
    if old_ink:
        c.saveLayerAlpha(skia.Rect.MakeLTRB(-354, -354, 354, 354), round(255 * old_ink))
        wind(c, 0, 0, RADIUS, 1, sweep=8, sweep_alpha=1 - ease(b, 48, 49.1))
        c.restore()

    # Three intersections are exactly eight of the wind ward's native 24 rays apart.
    for i, point in enumerate(VERTICES):
        on = ease(b, 48.06 + 0.52 * i, 48.47 + 0.52 * i)
        if on:
            angle = ANGLES[0] + 120 * i
            line(c, *radial(0, 0, RADIUS * 0.52, angle), *point, RED, 1.7, 180 * on * (1 - dark))
            circle(c, *point, 11 * on, NIGHT)
            circle(c, *point, 7 * on, YELLOW)
            circle(c, *point, 2.8 * on, RED)

    laid = ease(b, 50.45, 52.15)
    if laid:
        tri = path(VERTICES)
        c.save()
        c.clipPath(tri, True)
        c.clipPath(disk_path(*VERTICES[0], RADIUS * 2.08 * laid), True)
        c.drawPath(tri, ink(RED))
        # A folded face runs through the actual midpoints of the edges.
        for i in range(3):
            point = VERTICES[i]
            following = VERTICES[(i + 1) % 3]
            before = VERTICES[i - 1]
            middle = tuple((a + d) / 2 for a, d in zip(point, following))
            previous = tuple((a + d) / 2 for a, d in zip(before, point))
            poly(c, [point, middle, (0, 0)], (RUST, RED, PINK)[i])
            line(c, *previous, *middle, MILK, 1.25, 175)
        c.restore()

    # Follow one pen continuously around all three edges, including the return to the first pin.
    written = 3 * ramp(b, 49.14, 51.72)
    for i in range(3):
        amount = min(1, max(0, written - i))
        if amount:
            a, end = VERTICES[i], VERTICES[(i + 1) % 3]
            nib = tuple(mix(p, q, amount) for p, q in zip(a, end))
            line(c, *a, *nib, RED, 7.5)
            line(c, *a, *nib, tint(NIGHT, MILK, dark), 2.15)
            if i <= written < i + 1:
                circle(c, *nib, 6, YELLOW)
                circle(c, *nib, 2.4, NIGHT)

    # These are the other three real outer triangles. They open like a stack of plates.
    for i, end_angle in enumerate(ANGLES[1:], 1):
        began = 51.85 + (i - 1) * 0.49
        f = ease(b, began, began + 2.2)
        if f:
            corners = regular(0, 0, RADIUS, 3, mix(ANGLES[0], end_angle, f))
            color = (PINK, YELLOW, MILK)[i - 1]
            poly(c, corners, color, 2.6 if i == 2 else 1.6, 245 * f)
            for p in corners:
                circle(c, *p, 3.0, color, alpha=235 * f)

    # The incircle is tangent to all three sides. Its moving contact becomes the next hub.
    reveal = ease(b, 52.38, 55.3)
    reach = ease(b, 52.95, 56.25)
    if reveal:
        arc(c, 0, 0, INRADIUS, -30, 360 * reveal, NIGHT, 6.3, 245 * reveal)
        arc(c, 0, 0, INRADIUS, -30, 360 * reveal, YELLOW, 2.3, 255 * reveal)
        for i in range(3):
            a = -30 + 120 * i
            circle(c, *radial(0, 0, INRADIUS, a), 4.2, YELLOW, alpha=255 * reveal)
    if reach:
        line(c, 0, 0, TANGENT[0] * reach, TANGENT[1] * reach, YELLOW, 2.0)
        circle(c, *TANGENT, 5.5, NIGHT, alpha=255 * reach)
        circle(c, *TANGENT, 2.6, MILK, alpha=255 * reach)
        rays = ease(b, 55.7, 58.7)
        if rays:
            for i in range(12):
                a = -120 + i * 30
                end = radial(*TANGENT, (22 + 26 * (i % 3 == 0)) * rays, a)
                line(c, *TANGENT, *end, YELLOW if i % 3 == 0 else MILK, 1.0, 240 * rays)
            circle(c, *TANGENT, 13 * rays, RED, 1.4)
    c.restore()
    paper_marks(c, 1 - ease(b, 48.5, 50.1))
    aperture = ease(b, 58.15, 60)
    if aperture:
        # Follow the same point through the circular aperture into the wide ray fan.
        c.save()
        c.clipPath(disk_path(sx, sy, 1720 * aperture), True)
        c.translate(sx - 189, sy - 715)
        fan(c, 60)
        c.restore()


def fan(c, b):
    t = b - 60
    box(c, 0, 0, W, H, DEEP)
    x = mix(189, 721, ease(t, 0, 4))
    y = mix(715, 526, out(t, 0, 4))
    slide = 11 * sin(t * 0.92)
    for i in range(24):
        a = -193 + i * 15 + slide
        shade = (BLUE, RED, NIGHT, YELLOW, BLUE, RUST)[i % 6]
        poly(
            c,
            [(x, y), radial(x, y, 2190, a), radial(x, y, 2190, a + 6.6 + 2 * sin(t + i * 0.28))],
            shade,
        )
        line(c, x, y, *radial(x, y, 1700, a + 8), PERI, 0.9, 155)
    radius = mix(180, 355, ease(t, 0, 4))
    circle(c, x, y, radius, NIGHT)
    for i in range(12):
        a = -90 + 30 * i - slide
        poly(
            c,
            [
                radial(x, y, r, a + d)
                for r, d in [
                    (radius, 0),
                    (radius * 0.64, 8),
                    (radius * 0.34, 0),
                    (radius * 0.64, -7),
                ]
            ],
            (RED, BLUE, YELLOW)[i % 3],
        )
    for i in range(3):
        circle(c, x, y, radius * (0.70 + i * 0.11), MILK, 1.2, 185)
    ticks(c, x, y, radius * 1.07, 108, 12 + slide, YELLOW, 14, 209, 1.3)
    circle(c, x, y, radius * 0.17, RED)
    circle(c, x, y, 5, MILK)


def slices(c, b):
    t = b - 64
    box(c, 0, 0, W, H, NIGHT)
    angles = (-25, 18, -12)
    for i, (color, fg) in enumerate([(RED, NIGHT), (YELLOW, BLUE), (BLUE, MILK)]):
        drift = 65 * sin(t * 1.08 + i * 0.72)
        x = -250 + i * 629 + drift
        quad = [(x + 240, -10), (x + 759, -10), (x + 462, 910), (x - 58, 910)]
        c.save()
        c.clipPath(path(quad), True)
        box(c, -25, -25, 1650, 950, color)
        cx = x + 238
        cy = 420 + 90 * sin(t * 0.8 + i * 2.15)
        radius = 260 + 35 * i
        for j in range(6):
            if i == 0:
                poly(
                    c,
                    regular(cx, cy, radius + j * 20, 3, angles[i] + t * 11),
                    fg,
                    7.5 if j == 0 else 2,
                )
            elif i == 1:
                circle(c, cx, cy, radius * 0.57 + j * 35, fg, 11 if j == 2 else 2.6)
            else:
                arc(c, cx, cy, 140 + j * 27, -88 + t * 12, 244, fg, 3 if j % 2 else 7)
        if i == 2:
            for k in range(18):
                line(c, cx, cy, *radial(cx, cy, 866, k * 20 + t * 12), YELLOW, 1.4)
        ticks(c, cx, cy, radius * 0.89, 72, angles[i] + t * 9, fg, 15, 192)
        circle(c, cx, cy, 8, fg)
        c.restore()
        line(c, *quad[0], *quad[3], MILK, 1.7)


def macro(c, b):
    t = b - 68
    # Four matched crops. Each cut follows a vertex to the next increasing magnification.
    idx = 0 if t < 1.5 else 1 if t < 2.5 else 2 if t < 3.25 else 3
    cx, cy, zoom, angle = [
        (220, 740, 2.7, -14),
        (1010, 810, 3.75, 19),
        (210, 60, 4.6, 42),
        (1250, 543, 4.05, 72),
    ][idx]
    box(c, 0, 0, W, H, (DEEP, RED, NIGHT, DEEP)[idx])
    c.save()
    c.translate(cx + 35 * sin(t * 2), cy)
    c.rotate(angle + t * 3)
    c.scale(zoom, zoom)
    if idx != 1:
        poly(c, regular(0, 0, 294, 3, -90), RED)
        poly(c, regular(0, 0, 263, 3, -90), NIGHT)
    fire_layer(c, ("tri", "circle", "ray", "tri")[idx], 1, False)
    arc(c, 0, 0, 268, -56, 227, YELLOW, 4)
    arc(c, 0, 0, 272, -38, 114, MILK, 1)
    c.restore()


def chase(c, b):
    if b < 60:
        seed(c, b)
    elif b < 64:
        fan(c, b)
    elif b < 68:
        slices(c, b)
    else:
        macro(c, b)
