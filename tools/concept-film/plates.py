"""The cut disc, the still wind plate and the registered flame plate."""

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
    GOLD,
    MILK,
    PERI,
    ease,
    out,
    mix,
    tint,
    box,
    line,
    circle,
    arc,
    ticks,
    poly,
    radial,
    regular,
    disk_path,
    svg,
    wind,
    fire_layer,
    color_faces,
)
from timeline import ALIGN

TRI_MOTION = (-0.76, 0.29, 0.42)


def blade(c, x, y, angle, start, end, weight=3, head=True):
    if end <= start:
        return
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    line(c, start, 0, end, 0, YELLOW, weight)
    if head:
        poly(c, [(end - 46, -4), (end + 23, 0), (end - 46, 4)], MILK)
        line(c, end - 104, 7.5, end - 47, 7.5, YELLOW, 1.5)
    c.restore()


def cut_disc(c, b):
    box(c, 0, 0, W, H, BLUE)
    tuck = ease(b, 3.25, 6.25)
    x = mix(1155, 811, tuck)
    y = mix(217, 454, tuck)
    r = mix(565, 244, tuck)
    split = ease(b, 1.08, 3.14)
    open_out = ease(b, 3.48, 5.87)
    tip = mix(-1390, 1080, out(b, 0.02, 3.55))
    # Two oversize tangent arcs introduce the instrument before its first reveal.
    arc(c, x, y, r * 1.19, 40, 221, PERI, 1.25, 141 * (1 - tuck))
    arc(c, x, y, r * 1.22, -18, 164, NIGHT, 2, 150 * (1 - tuck))
    ticks(c, x, y, r * 1.19, 54, 73, PERI, 12, 138 * (1 - tuck), 1.2, 154)
    if b > 2.25:
        reveal = ease(b, 2.25, 5.5)
        seal_r = mix(334, 242, tuck)
        c.save()
        c.translate(x, y)
        c.rotate(35 * (1 - reveal))
        for j in range(2):
            tri = regular(
                0,
                0,
                seal_r * (0.73 + 0.27 * reveal),
                3,
                -90 + 180 * j + (1 - reveal) * 52 * (1 - 2 * j),
            )
            poly(c, tri, MILK if j == 0 else YELLOW, 4.1, 255 * reveal)
        circle(c, 0, 0, seal_r, MILK, 3, 255 * reveal)
        circle(c, 0, 0, seal_r * 0.5, PERI, 1.7, 255 * reveal)
        poly(c, regular(0, 0, seal_r * 0.5, 6), GOLD, 1.4, 220 * reveal)
        ticks(c, 0, 0, seal_r * 1.09, 72, -90, YELLOW, 13, 225 * reveal, 1.5)
        for xx, yy in regular(0, 0, seal_r, 6):
            circle(c, xx, yy, 3.9, YELLOW)
        # The returning low note travels once around the six vertices of the revealed seal.
        for index, (xx, yy) in enumerate(regular(0, 0, seal_r, 6)):
            age = b - 6 - 0.055 * index
            if 0 < age < 0.62:
                stroke = ease(age, 0, 0.065) * (1 - ease(age, 0.12, 0.62))
                circle(c, xx, yy, 5 + 8 * out(age, 0, 0.62), YELLOW, 1.85, 250 * stroke)
        c.restore()
    for h in (-1, 1):
        c.save()
        c.translate(x, y)
        c.rotate(-28)
        slip = split * 34 + open_out * 850
        c.translate(h * slip, h * (split * 38 + open_out * 705))
        c.clipRect(
            skia.Rect.MakeLTRB(-1900, -1700 if h < 0 else 0, 1900, 0 if h < 0 else 1700), True
        )
        circle(c, 0, 10, r + 6, NIGHT)
        circle(c, 0, 0, r, RED if h < 0 else tint(RED, PINK, 0.88 * split))
        c.save()
        c.clipPath(disk_path(0, 0, r), True)
        # Engraved eccentric ellipses pick up the circular part's displacement.
        for k in range(5):
            arc(c, 0, 0, r - 13 - k * 5, -12, 160, MILK if k == 0 else RUST, 1.3, 144)
        for k in range(13):
            arc(c, -r * 0.17, r * 0.06, r * (0.59 + k * 0.016), -92, 130 + 5 * k, RUST, 1.45, 175)
        arc(c, 0, 0, r * 0.72, 78, 113, YELLOW, 3, 206)
        ticks(c, 0, 0, r * 0.91, 46, -156, MILK, 12, 180, 1.3, 119)
        # The two exposed edges stay attached to their own halves as the disc separates.
        lip = tip - h * slip
        if lip > -r:
            c.save()
            c.clipRect(skia.Rect.MakeLTRB(-r, -r, min(r, lip), r), True)
            line(c, -r, h * 3, r, h * 3, NIGHT, 6)
            line(c, -r, h * 6.4, r, h * 6.4, YELLOW if h < 0 else MILK, 2.8, 236)
            for j in range(11):
                sx = -r * 0.92 + j * r * 0.178
                line(c, sx, h * 7, sx + 10, h * 16, RUST if h < 0 else NIGHT, 1.7, 200)
            c.restore()
        c.restore()
        c.restore()
    blade(c, x, y, -28, -1455, tip, 2.5 if b < 3 else 1.7, b < 3.9)
    speed = ease(b, 0.14, 0.52) * (1 - ease(b, 1.62, 2.08))
    if speed:
        c.save()
        c.translate(x, y)
        c.rotate(-28)
        poly(
            c,
            [(tip - 142, 0), (tip - 15, -5.4), (tip + 22, 0), (tip - 15, 5.4)],
            YELLOW,
            alpha=242 * speed,
        )
        line(c, tip - 94, -8, tip - 36, -8, MILK, 1.65, 225 * speed)
        c.restore()
    # The exiting edge has exactly the angle and centre of the incoming punched belt.
    tail = ease(b, 6.9, 8)
    if tail:
        c.save()
        c.translate(800, 450)
        c.rotate(-16)
        extent = 1200 * tail
        box(c, -extent, -tail * 72, 2 * extent, tail * 144, YELLOW)
        c.restore()


def still_wind(c, b):
    box(c, 0, 0, W, H, MILK)
    wind(c, 510, 450, 246, True, max(0, b - 40))
    paper_marks(c, 1.0)


def paper_marks(c, amount):
    line(c, 238, 450, 202, 450, DEEP, 1.2, 130 * amount)
    line(c, 810, 450, 835, 450, DEEP, 0.9, 120 * amount)
    circle(c, 842, 450, 2.25, RED, alpha=255 * amount)


def margins(c, b, energy=1):
    """Cropped rims on the sides continue the offscreen plate past the hero frame."""
    if energy <= 0:
        return
    if energy < 1:
        c.saveLayerAlpha(skia.Rect.MakeWH(W, H), round(255 * energy))
    delta = (1 - ease(b, 76, 80)) * 54
    for side in (-1, 1):
        x = -235 - delta if side < 0 else 1870 + delta
        x += side * 350 * (1 - energy)
        y = 223 if side < 0 else 678
        r = 525 if side < 0 else 532
        hue = tint(RED if side < 0 else YELLOW, NIGHT, 0.39 * ease(b, 75.2, 80))
        circle(c, x, y, r, hue)
        circle(c, x, y, r - 39, DEEP)
        circle(c, x, y, r - 57, NIGHT)
        arc(c, x, y, r + 14, 0, 360, PERI, 1.4, 155)
        ticks(c, x, y, r - 24, 150, 7, hue, 12, 210, 1.3)
        arc(c, x, y, r - 105, 0, 360, hue, 1.6, 120)
    line(c, 0, 450, 345, 450, PERI, 0.9, 153)
    line(c, 1255, 450, W, 450, PERI, 0.9, 153)
    for x in (343, 1257):
        poly(c, regular(x, 450, 4.5, 4), YELLOW, alpha=238)
    if energy < 1:
        c.restore()


def flame_pose(b):
    z = 1 - ease(b, 72, ALIGN)
    seat = ease(b, 77.75, ALIGN)
    r = mix(327, 660, z)
    spread = 280 * z + 42 * (1 - seat)
    phase = max(0, ALIGN - b) * 11 * (1 - ease(b, 78, ALIGN))
    return r, spread, phase, seat


def registration(c, b, closing=False):
    retraction = ease(b, 88, 91.35) if closing else 0.0
    box(c, 0, 0, W, H, tint(NIGHT, BLUE, retraction))
    margins(c, b, 1 - retraction)
    r, spread, phase, seat = flame_pose(b)
    cx, cy = mix(800, 466, ease(b, 88, 90.75) if closing else 0), 450
    c.save()
    c.translate(cx, cy)
    c.scale(r / 300, r / 300)
    if retraction < 1:
        opening = 1 - retraction
        ground = ease(b, 74.4, 79.4)
        circle(c, 0, 0, 319 * opening, DEEP, alpha=255 * ground)
        circle(c, 0, 0, 303 * opening, NIGHT, alpha=255 * ground)
        c.save()
        c.translate(spread * TRI_MOTION[0], spread * TRI_MOTION[1])
        c.rotate(phase * TRI_MOTION[2])
        if retraction:
            c.clipPath(disk_path(0, 0, max(0.1, 303 * (1 - retraction))), True)
        color_faces(c, 0, mix(0.78, 1, seat))
        c.restore()
        for layer, dx, dy, spin in [
            ("ray", 0.78, -0.24, -1.28),
            ("circle", -0.37, -0.63, 0.68),
            ("tri", *TRI_MOTION),
        ]:
            c.save()
            c.translate(spread * dx, spread * dy)
            c.rotate(phase * spin)
            fire_layer(c, layer, opening, ease(b, 75.6, 79.1))
            c.restore()
        turn = phase * 0.5 + 5 * ease(b, ALIGN, 85)
        outer_ink = ease(opening, 0.77, 0.97)
        if outer_ink:
            ticks(c, 0, 0, 344, 144, -91 + turn, MILK, 8, 171 * outer_ink, 1.1)
            for i in range(12):
                a = -90 + i * 30 + turn
                arc(c, 0, 0, 355, a + 2, 7, YELLOW if i % 3 == 0 else PERI, 1.8, 225 * outer_ink)
                if i % 3 == 0:
                    poly(
                        c,
                        [
                            radial(0, 0, rr, a + d)
                            for rr, d in [(362, 0), (353, -0.75), (353, 0.75)]
                        ],
                        RED,
                        alpha=255 * outer_ink,
                    )
        if 78.9 < b < ALIGN:
            approach = ease(b, 78.9, ALIGN)
            for i in range(12):
                a = -90 + 30 * i
                head = mix(390, 307, approach)
                alpha = 205 * ease(b, 78.9, 79.22) * (1 - ease(b, 79.72, ALIGN))
                line(
                    c,
                    *radial(0, 0, head, a),
                    *radial(0, 0, head + 12 * (1 - approach), a),
                    YELLOW,
                    2,
                    alpha
                )
        if ALIGN <= b < 81.1:
            pulse = out(b, ALIGN, 81.1)
            light = ease(b, ALIGN, ALIGN + 0.15) * (1 - pulse)
            circle(c, 0, 0, 306 + 75 * pulse, MILK, 1.9, 190 * light)
            for i in range(12):
                a = -90 + i * 30
                inner = radial(0, 0, 297 + 57 * pulse, a)
                tip = radial(0, 0, 319 + 103 * pulse, a)
                line(c, *inner, *tip, YELLOW if i % 3 else MILK, 2.1, 238 * light)
            circle(c, 0, 0, 9.5 * (1 - pulse), MILK, alpha=255 * light)
        circle(c, 0, 0, 4.2, YELLOW)
    c.restore()
    if closing:
        title_card(c, b, retraction, cx, r * 0.98)


def title_card(c, b, shrink, x, flame_radius):
    # The two opposite flame triangles have the same directions as the real logo outlines.
    size = 322
    radius = mix(flame_radius, size * 150 / 400, shrink)
    gild = ease(b, 88, 88.65)
    detail = ease(b, 89.7, 91.1)
    if gild and detail < 1:
        weight = mix(2.65, size * 2.9 / 400, shrink)
        alpha = 255 * gild * (1 - detail)
        for angle in (-90, 90):
            poly(c, regular(x, 450, radius, 3, angle), tint(PINK, GOLD, gild), weight, alpha)
        circle(c, x, 450, radius, GOLD, weight, alpha)
        circle(c, x, 450, radius / 2, GOLD, weight, alpha * ease(b, 88.5, 89.45))
    if detail:
        crest = radius * 400 / 150
        svg(c, "emblem", x - crest / 2, 450 - crest / 2, crest, detail)
    if b >= 91.62:
        svg(c, "wordmark", 695, 349, 595)
        return
    # Clip in the blank space between glyphs. Each complete set of strokes settles together.
    type_x = max(695, x + radius * (1 + 0.24 * detail) + 40)
    for i, (left, top, right, bottom) in enumerate(
        [
            (0, 0, 140, 150),
            (140, 0, 282, 150),
            (282, 0, 424, 150),
            (424, 0, 610, 150),
            (0, 150, 610, 204),
        ]
    ):
        start = 90.17 + 0.16 * i if i < 4 else 90.78
        arrival = ease(b, start, start + (0.62 if i < 4 else 0.84))
        if arrival:
            c.save()
            c.translate(type_x, 349 + (1 - arrival) * (13 if i < 4 else 6))
            c.scale(595 / 610, 595 / 610)
            c.clipRect(skia.Rect.MakeLTRB(left, top, right, bottom))
            svg(c, "wordmark", 0, 0, 610, arrival)
            c.restore()
