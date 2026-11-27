"""Travelling apertures, interference printing and the accelerating plate chase."""

from math import cos, sin, exp, pi, radians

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
    VIOLET,
    PORTS,
    ease,
    out,
    mix,
    ink,
    path,
    poly,
    box,
    line,
    arc,
    circle,
    radial,
    regular,
    disk_path,
    ellipse_clip,
    ticks,
    hatch,
    wind,
    fire_layer,
)
from plates import blade, still_wind


def ribbon_path(points):
    result = skia.Path()
    result.moveTo(*points[0])
    for i in range(len(points) - 1):
        a, b, c, d = (
            points[max(0, i - 1)],
            points[i],
            points[i + 1],
            points[min(len(points) - 1, i + 2)],
        )
        result.cubicTo(
            b[0] + (c[0] - a[0]) / 6,
            b[1] + (c[1] - a[1]) / 6,
            c[0] - (d[0] - b[0]) / 6,
            c[1] - (d[1] - b[1]) / 6,
            *c
        )
    return result


def approach_wind(c, b):
    zoom = ease(b, 22.65, 26.15)
    scale = 1 + 5.8 * zoom**1.7
    x = 800 - (scale - 1) * 253
    y = 450 + (scale - 1) * 146
    wind(c, x, y, 307 * scale)
    if zoom:
        blade(c, x, y, -30, 0, 307 * scale * 1.55, 1 + 94 * zoom**2, False)


def belt(c, b):
    box(c, 0, 0, W, H, BLUE)
    fold = ease(b, 15.8, 22.1)
    if b >= 22.1:
        approach_wind(c, b)
        return
    c.save()
    magnify = ease(b, 11.45, 12.45) * (1 - ease(b, 13.85, 15.65))
    c.translate(873, 438)
    c.scale(1 + 0.87 * magnify, 1 + 0.87 * magnify)
    c.rotate(-5.5 * magnify)
    c.translate(-873, -438)
    # The diagonal plate moves behind the pin-fed ribbon, independently of the ports.
    bg = ease(b, 8.1, 11.1) * (1 - fold)
    if bg:
        cx = mix(1525, 1284, out(b, 8.1, 15))
        circle(c, cx, -148, 477, RED, alpha=255 * bg)
        arc(c, cx, -148, 489, 17, 159, MILK, 1.65, 160 * bg)
        ticks(c, cx, -148, 477, 54, 20, MILK, 13, 170 * bg, 1.25, 126)
        arc(c, 82, 955, 369, 190, 165, PERI, 1.45, 168 * bg)
        arc(c, 82, 955, 355, 190, 165, PERI, 1.1, 103 * bg)
    if fold:
        c.saveLayerAlpha(None, round(255 * ease(b, 17.2, 21.8)))
        approach_wind(c, min(b, 22))
        c.restore()
    angle = radians(-16)
    dist = 181 + 17 * sin((b - 8) * 0.55) * (1 - fold)
    travel = 60 * sin((b - 8) * 0.67) * (1 - fold)
    centers = []
    for i, (nx, ny, _) in enumerate(PORTS):
        pos = (i - 3.5) * dist + travel
        u = ease(b, 15.4 + 0.23 * (7 - i), 20.0 + 0.25 * (7 - i))
        starts = (800 + cos(angle) * pos, 450 + sin(angle) * pos)
        ends = (800 + 307 * nx, 450 + 307 * ny)
        lift = sin(pi * u) * (125 + 18 * i)
        centers.append(
            (mix(starts[0], ends[0], u) + lift * sin(i * 0.77), mix(starts[1], ends[1], u) - lift)
        )
    head = (centers[0][0] - 560 * (1 - fold), centers[0][1] + 161 * (1 - fold))
    tail = (centers[-1][0] + 560 * (1 - fold), centers[-1][1] - 161 * (1 - fold))
    spine = ribbon_path([head, *centers, tail])
    thick = mix(144 + 67 * ease(b, 8.1, 10.1), 10, fold)
    hole = mix(63, 307 * PORTS[0][2], fold)
    fade = 1 - ease(b, 20.45, 22.1)
    c.saveLayerAlpha(None, round(255 * fade))
    holes = skia.Path()
    sizes = []
    for i, (x, y) in enumerate(centers):
        rr = hole * out(b, 8.15 + 0.3 * i, 9.05 + 0.3 * i)
        sizes.append(rr)
        if rr > 0:
            holes.addCircle(x, y, rr)
    c.save()
    c.clipPath(holes, skia.ClipOp.kDifference, True)
    c.drawPath(spine, ink(NIGHT, 255, thick + 12))
    c.drawPath(spine, ink(YELLOW, 255, thick))
    c.drawPath(spine, ink(RUST, 165, thick * 0.78))
    c.drawPath(spine, ink(YELLOW, 255, max(1, thick * 0.78 - 2.5)))
    c.restore()
    for i, ((x, y), rr) in enumerate(zip(centers, sizes)):
        if rr < 0.7:
            continue
        c.save()
        ellipse_clip(c, x, y, rr, rr)
        circle(c, x, y, rr, DEEP if i % 3 else NIGHT)
        a = -90 + 45 * i + (b - 8 - i * 0.44) * 66 * (1 - fold)
        a = mix(a, -90 - 45 * i, fold)
        poly(
            c,
            [(x, y), radial(x, y, rr * 1.6, a), radial(x, y, rr * 1.6, a + 25)],
            RED if i % 2 else VIOLET,
        )
        for k in range(4):
            end = radial(x, y, rr, a + k * 90)
            line(c, x, y, *end, MILK, 2.1)
        for k in range(4):
            arc(
                c,
                x,
                y,
                rr * (0.62 + 0.08 * k),
                a + 23,
                99,
                [RED, YELLOW, PERI, MILK][k],
                1.35 if k != 1 else 3.3,
            )
        circle(c, x, y, 2.8, YELLOW)
        ticks(c, x, y, rr * 0.84, 18, a + 75, PERI, 4.7, 220, 1, 120)
        c.restore()
        arc(c, x, y, rr + 4, 20, 217, NIGHT, 1.5)
    c.restore()
    c.restore()


def stripe_field(c, b, foreground, ground, spacing, angle, phase, amplitude, center):
    box(c, -1200, -900, 4000, 2700, ground)
    c.save()
    c.translate(800, 450)
    c.rotate(angle)
    xs = range(-1270, 1300, 34)
    for k in range(-int(1040 / spacing) - 2, int(1040 / spacing) + 3):
        top = []
        bot = []
        y0 = k * spacing + phase
        for xx in xs:
            envelope = exp(-(((xx - center) / 345) ** 2))
            dy = amplitude * envelope * sin(xx * 0.0078 + k * 0.19 + b * 0.63)
            yy = y0 + dy
            width = spacing * (0.41 + 0.14 * envelope * cos(k * 0.23 + b * 0.53))
            top.append((xx, yy))
            bot.append((xx, yy + width))
        poly(c, top + bot[::-1], foreground)
    c.restore()


def interference(c, b):
    if b < 26.25:
        box(c, 0, 0, W, H, BLUE)
        approach_wind(c, b)
        if b > 25.34:
            # The broadening ray uncovers the first stripe field along its own edge.
            aperture = 1500 * ease(b, 25.34, 26.25)
            c.save()
            c.translate(800, 450)
            c.rotate(-30)
            c.clipRect(skia.Rect.MakeLTRB(-1600, -aperture, 1600, aperture), True)
            c.rotate(30)
            c.translate(-800, -450)
            stripe_field(c, b, NIGHT, BLUE, 74, -30, 0, 58, -840)
            c.restore()
        return
    if b >= 37.5:
        still_wind(c, 40)
        closure = ease(b, 37.55, 40)
        c.save()
        c.translate(801, 452)
        c.rotate(-19)
        limit = mix(1280, 0, closure)
        c.clipRect(skia.Rect.MakeLTRB(-1700, -limit, 1700, limit), True)
        c.rotate(19)
        c.translate(-801, -452)
        stripe_field(c, b, RED, NIGHT, 65, -29, (b * 24) % 65, 74, 360)
        blade(c, 800, 450, -19, -1250, 1200, max(0.7, 5 * (1 - closure)), False)
        c.restore()
        return
    t = b - 26.25
    if b < 32:
        base, fg, inside_bg, inside_fg = BLUE, NIGHT, RED, YELLOW
        slope = -30 + 6 * sin(t * 0.69)
        spacing = 74 + 18 * sin(t * 0.58)
        lens_x = mix(-215, 1180, out(b, 26.25, 32.4))
        lens_y = 440 - 150 * sin(pi * ease(b, 26.25, 32.2))
        rx = mix(190, 412, ease(b, 26.25, 30.3))
    else:
        base, fg, inside_bg, inside_fg = YELLOW, RED, DEEP, MILK
        slope = -29 + 2.5 * sin(t * 0.8)
        spacing = 58
        lens_x = mix(1160, 395, ease(b, 32, 36.85))
        lens_y = 470 + 112 * sin(t * 0.79)
        rx = 380 + 81 * sin(t * 0.9)
    center = -840 + ((t * 259) % 1810)
    stripe_field(
        c, b, fg, base, spacing, slope, (t * 65) % spacing, 58 + 25 * sin(t * 0.54), center
    )
    aspect = 0.83 - 0.30 * ease(b, 32.2, 33.7) * (1 - ease(b, 34.2, 35.8))
    c.save()
    ellipse_clip(c, lens_x, lens_y, rx, rx * aspect)
    stripe_field(
        c,
        b,
        inside_fg,
        inside_bg,
        spacing * 0.68,
        -slope * 0.63,
        -(t * 51) % (spacing * 0.68),
        61,
        center * 0.63,
    )
    c.restore()
    c.save()
    c.translate(lens_x, lens_y)
    c.scale(1, aspect)
    circle(c, 0, 0, rx, NIGHT, 3.1)
    arc(c, 0, 0, rx + 9, 19, 127, MILK if b < 32 else NIGHT, 2.3)
    ticks(c, 0, 0, rx + 9, 53, 20, MILK if b < 32 else NIGHT, 9, 205, 1, 120)
    shear = ease(b, 29.5, 31.3) * (1 - ease(b, 34.5, 36))
    for j in range(1, 4):
        arc(
            c,
            j * 12 * shear,
            0,
            rx + 8 * j * shear,
            -66,
            122,
            (RED, YELLOW, PERI)[j - 1],
            3.5,
            225 * shear,
        )
    c.restore()
    if b > 35.45:
        # A physical diagonal blade carries the reversal to the next shot.
        u = ease(b, 35.45, 37.45)
        x = mix(-480, 2150, u)
        poly(c, [(x - 340, -40), (x - 272, -40), (x + 155, 950), (x + 68, 950)], NIGHT)
        line(c, x - 265, -40, x + 163, 950, MILK, 3.4)


def triangle_press(c, b):
    box(c, 0, 0, W, H, BLUE)
    t = b - 48
    for i, (x, y, r, a) in enumerate(
        [(297, 575, 545, -21), (1135, 287, 493, 106), (1190, 978, 674, 211)]
    ):
        u = out(t, i * 0.52, i * 0.52 + 1.5)
        dx, dy = radial(0, 0, (1 - u) * 850, a + 133)
        pts = regular(x + dx, y + dy, r, 3, a + 11 * (1 - u))
        poly(c, pts, [RED, PINK, RUST][i])
        poly(c, pts, NIGHT, 3.4)
        for k in range(2, 8):
            pts = regular(x + dx, y + dy, r - k * 9, 3, a + 11 * (1 - u))
            poly(c, pts, [RUST, RED, YELLOW][i], 1.1, 175)
    cut = out(t, 0.55, 3.4)
    circle(c, 807, 468, 177 * cut, NIGHT)
    arc(c, 807, 468, 189 * cut, -83, 216, MILK, 2.2)
    ticks(c, 807, 468, 184 * cut, 34, -77, YELLOW, 11, 220, 1.25, 118)
    blade(c, 807, 468, -31, -1200, mix(-850, 710, cut), 3.5)
    if t < 0.85:
        c.save()
        c.clipPath(disk_path(510, 450, 10 + out(t, 0, 0.85) * 1450), skia.ClipOp.kDifference, True)
        still_wind(c, 48)
        c.restore()


def gouge(c, b):
    t = b - 52
    box(c, 0, 0, W, H, RED)
    # Cut three notches from one vermilion plate, each exposing a different depth.
    x = mix(185, 770, ease(t, 0, 4))
    for i, (dx, y, r) in enumerate([(-585, -85, 607), (-197, 424, 421), (368, 942, 600)]):
        cx = x + dx
        circle(c, cx, y, r, NIGHT)
        circle(c, cx + 13, y - 5, r - 15, BLUE if i != 1 else DEEP)
        for j in range(4):
            arc(c, cx, y, r - 42 - j * 6, 7 + 53 * i, 162, PERI, 1.3, 197)
        arc(c, cx, y, r + 9, 29, 105, YELLOW, 3)
        ticks(c, cx, y, r - 23, 75, -157, PERI, 10, 207, 1.1, 215)
    blade(c, 780, 450, -31, -1300, mix(-590, 1170, out(t, 0, 2)), 3.6)
    c.save()
    c.translate(x + 493, 340)
    c.rotate(-31)
    hatch(c, -94, 0, 160, 20, 9, NIGHT, 2, 210)
    c.restore()


def vertex(c, b):
    t = b - 56
    box(c, 0, 0, W, H, MILK)
    vx = mix(944, 648, ease(t, 0, 4))
    vy = 458
    poly(c, [(-200, 900), (vx, vy), (1768, 967)], NIGHT)
    poly(c, [(-180, -110), (628, -100), (vx, vy)], BLUE)
    poly(c, [(vx, vy), (1435, -88), (1970, -95)], RED)
    for i in range(10):
        a = 196 + i * 3.1
        line(c, vx, vy, *radial(vx, vy, 1400, a), DEEP, 1.2, 170)
    for i in range(12):
        r = 135 + 23 * i + 18 * sin(t * 0.92 + i * 0.22)
        arc(c, vx, vy, r, -42, 58, YELLOW if i % 3 == 0 else RUST, 3.9 if i % 3 == 0 else 1.2)
    for i in range(12):
        reach = out(t, 0.09 * i, 0.09 * i + 0.84)
        if reach:
            angle = -168 + i * 30 + 11 * (1 - reach)
            a = radial(vx, vy, 33, angle)
            z = radial(vx, vy, 50 + reach * (100 + 39 * (i % 4)), angle)
            line(c, *a, *z, YELLOW if i % 2 else RED, 2.6 if i % 3 else 5)
    circle(c, vx, vy, 44, NIGHT)
    circle(c, vx, vy, 29, MILK, 1.4)
    circle(c, vx, vy, 6, YELLOW)
    blade(c, vx, vy, -31, -1190, 1350, 2, False)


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
    if b < 52:
        triangle_press(c, b)
    elif b < 56:
        gouge(c, b)
    elif b < 60:
        vertex(c, b)
    elif b < 64:
        fan(c, b)
    elif b < 68:
        slices(c, b)
    else:
        macro(c, b)
