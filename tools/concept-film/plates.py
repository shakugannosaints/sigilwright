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
from timeline import ALIGN, BEAT, HOLD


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
        c.restore()
    for h in (-1, 1):
        c.save()
        c.translate(x, y)
        c.rotate(-28)
        c.translate(h * (split * 34 + open_out * 755), h * (split * 38 + open_out * 630))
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
        line(c, -r * 0.93, -2, r * 0.93, -2, NIGHT, 2, 225 * split)
        c.restore()
        c.restore()
    s = out(b, 0.02, 2.1)
    blade(c, x, y, -28, -1455, mix(-1390, 1080, s), 2.5 if b < 3 else 1.7, b < 3.9)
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
    delta = (1 - ease(b, 76, 80)) * 54
    for side in (-1, 1):
        x = -235 - delta if side < 0 else 1870 + delta
        y = 223 if side < 0 else 678
        r = 525 if side < 0 else 532
        hue = RED if side < 0 else YELLOW
        circle(c, x, y, r, hue, 0, 255 * energy)
        circle(c, x, y, r - 39, DEEP, 0, 255 * energy)
        circle(c, x, y, r - 57, NIGHT, 0, 255 * energy)
        arc(c, x, y, r + 14, 0, 360, PERI, 1.4, 155 * energy)
        ticks(c, x, y, r - 24, 150, 7, hue, 12, 210 * energy, 1.3)
        arc(c, x, y, r - 105, 0, 360, hue, 1.6, 120 * energy)
    line(c, 0, 450, 345, 450, PERI, 0.9, 153 * energy)
    line(c, 1255, 450, W, 450, PERI, 0.9, 153 * energy)
    for x in (343, 1257):
        poly(c, regular(x, 450, 4.5, 4), YELLOW, alpha=238 * energy)


def registration(c, b, closing=False):
    retraction = ease(b, 88, 91.35) if closing else 0.0
    box(c, 0, 0, W, H, tint(NIGHT, BLUE, retraction))
    margins(c, b, 1 - retraction)
    z = 1 - ease(b, 72, ALIGN)
    seat = ease(b, 77.75, ALIGN)
    r = mix(316, 660, z)
    spread = 280 * z + 42 * (1 - seat)
    phase = max(0, ALIGN - b) * 11 * (1 - ease(b, 78, ALIGN))
    cx, cy = mix(800, 466, retraction), 450
    c.save()
    c.translate(cx, cy)
    c.scale(r / 300, r / 300)
    if retraction < 1:
        opening = 1 - retraction
        ground = ease(b, 74.4, 79.4)
        circle(c, 0, 0, 319 * opening, DEEP, alpha=255 * ground)
        circle(c, 0, 0, 303 * opening, NIGHT, alpha=255 * ground)
        c.save()
        c.translate(-spread * 0.76, spread * 0.29)
        c.rotate(phase * 0.42)
        if retraction:
            c.clipPath(disk_path(0, 0, max(0.1, 303 * (1 - retraction))), True)
        color_faces(c, 0, mix(0.78, 1, seat))
        c.restore()
        for layer, dx, dy, spin in [
            ("ray", 0.78, -0.24, -1.28),
            ("circle", -0.37, -0.63, 0.68),
            ("tri", -0.76, 0.29, 0.42),
        ]:
            c.save()
            c.translate(spread * dx, spread * dy)
            c.rotate(phase * spin)
            fire_layer(c, layer, opening, ease(b, 75.6, 79.1))
            c.restore()
        turn = phase * 0.5 + 5 * ease(b, ALIGN, 85)
        if opening > 0.88:
            ticks(c, 0, 0, 344, 144, -91 + turn, MILK, 8, 171 * opening, 1.1)
            for i in range(12):
                a = -90 + i * 30 + turn
                arc(c, 0, 0, 355, a + 2, 7, YELLOW if i % 3 == 0 else PERI, 1.8, 225 * opening)
                if i % 3 == 0:
                    poly(
                        c,
                        [
                            radial(0, 0, rr, a + d)
                            for rr, d in [(362, 0), (353, -0.75), (353, 0.75)]
                        ],
                        RED,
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
        title_card(c, b, retraction)


def title_card(c, b, shrink):
    appear = ease(b, 88.65, 91.3)
    if not appear:
        return
    if b * BEAT >= HOLD:
        appear = shrink = 1.0
    x = mix(800, 466, shrink)
    size = mix(220, 322, appear)
    c.save()
    c.clipRect(skia.Rect.MakeXYWH(x - size / 2, 450 - size / 2, size, max(1, size * appear)), True)
    svg(c, "emblem", x - size / 2, 450 - size / 2, size)
    c.restore()
    show = ease(b, 89.75, 91.55)
    width = 595
    if show:
        c.save()
        c.clipRect(skia.Rect.MakeXYWH(695, 343, width * show + 3, 215), True)
        svg(c, "wordmark", 695, 349, width)
        c.restore()
