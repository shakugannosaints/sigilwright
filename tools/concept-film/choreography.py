"""The wind ward lends three vertices to the first triangle of the flame plate."""

from bisect import bisect_right
from math import atan2, degrees, sin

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
    RAYS,
    TRIANGLES,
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
from plates import TRI_MOTION, flame_pose, paper_marks, registration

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
MACRO_BEATS = (68, 69.5, 70.5, 71.25, 72)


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


def diagonal_window(left, right, slope):
    h = H * 0.5
    return [
        (left + slope * h, 0),
        (right + slope * h, 0),
        (right - slope * h, H),
        (left - slope * h, H),
    ]


def tangent_position(b):
    # Through every lens change, the viewer can keep looking at the same actual tangent.
    x = 721 - 190 * ease(b, 63.15, 64.42) + 508 * ease(b, 64.42, 66.55) - 95 * ease(b, 66.65, 68.15)
    y = 526 - 113 * ease(b, 63.15, 65.08) + 39 * ease(b, 65.6, 67.6)
    return x - 35 * ease(b, 68.5, 71.25), y - 23 * ease(b, 68.7, 70.8)


def triangle_ink(c, macro_view):
    ground, face, mark = (NIGHT, RED, RED) if macro_view else (RED, RUST, NIGHT)
    poly(c, VERTICES, face)
    inner = regular(0, 0, RADIUS * (0.89 if macro_view else 0.75), 3, ANGLES[0])
    poly(c, inner, ground)
    for i, (r, triangle) in enumerate(TRIANGLES):
        outer = i < 4
        if r >= 0.13 or macro_view:
            color = mark if outer or i % 4 != 1 else (PINK if macro_view else MILK)
            c.drawPath(
                triangle,
                ink(
                    color,
                    237 if outer else mix(70, 172, ease(r, 0.12, 0.72)),
                    2.6 if outer else 1.0,
                ),
            )
    line(c, *VERTICES[0], *VERTICES[1], MILK, 1.25, 205)


def circle_ink(c, macro_view):
    face = RUST if macro_view else 0xECC044
    bright = YELLOW if macro_view else MILK
    field = RED if macro_view else YELLOW
    circle(c, 0, 0, RADIUS, face)
    circle(c, 0, 0, INRADIUS, field)
    c.save()
    c.clipPath(disk_path(0, 0, INRADIUS), True)
    poly(
        c,
        [(0, 0), radial(0, 0, 330, -30), radial(0, 0, 330, 30)],
        PINK if macro_view else 0xFFE692,
    )
    c.restore()
    for i, (cx, cy, r) in enumerate(RINGS):
        strong = i in (0, 1, 4)
        if r > 19 or macro_view:
            circle(
                c,
                cx,
                cy,
                r,
                (bright if macro_view else NIGHT) if strong else (MILK if macro_view else RUST),
                3.0 if strong else 0.95,
                245 if strong else 164,
            )
    arc(c, 0, 0, INRADIUS + 6, -62, 67, NIGHT, 1.25, 203)
    if macro_view:
        arc(c, 0, 0, INRADIUS + 8, -101, 111, YELLOW, 14)


def ray_ink(c, macro_view):
    for i in range(12):
        a = RAYS[i * 13]
        poly(
            c,
            [(0, 0), radial(0, 0, 1350, a), radial(0, 0, 1350, a + 8)],
            (DEEP, BLUE, NIGHT)[i % 3] if macro_view else (DEEP, 0x4056D4, BLUE)[i % 3],
        )
    for i, a in enumerate(RAYS):
        bright = i % 13 == 0
        line(
            c,
            0,
            0,
            *radial(0, 0, 1060, a),
            YELLOW if bright else PERI,
            2.0 if bright else 0.63,
            245 if bright else 142
        )
    arc(c, 0, 0, INRADIUS, -93, 174, MILK, 2.45)
    arc(c, 0, 0, RADIUS, -90, 181, RED, 4.2)


def print_layer(c, draw_ink, x, y, zoom, angle, macro_view, b):
    # Desk coordinates are shared by the three separations. The incircle touches the
    # red triangle at TANGENT, and a native principal ray also passes through that point.
    c.save()
    c.translate(x, y)
    c.scale(zoom, zoom)
    c.rotate(angle)
    c.translate(-TANGENT[0], -TANGENT[1])
    draw_ink(c, macro_view)
    strength = 1 - ease(b, 71.25, 71.85)
    # A notch catches light along the same physical edge as it changes from line to arc.
    c.translate(*TANGENT)
    c.rotate(60)
    c.scale(1 / zoom, 1 / zoom)
    poly(c, [(-59, 0), (-15, -3), (0, 0), (-15, 3)], YELLOW, alpha=235 * strength)
    poly(c, [(12, 0), (24, -2.5), (42, 0), (24, 2.5)], MILK, alpha=224 * strength)
    circle(c, 0, 0, 14, NIGHT, alpha=255 * strength)
    circle(c, 0, 0, 10, YELLOW, alpha=255 * strength)
    circle(c, 0, 0, 4.4, NIGHT, alpha=255 * strength)
    c.restore()


def slices(c, b):
    if b < 64.67:
        fan(c, min(b, 64))
        box(c, 0, 0, W, H, NIGHT, 255 * ease(b, 63.85, 64.67))
    else:
        box(c, 0, 0, W, H, NIGHT)
    x, y = tangent_position(b)
    zoom = mix(1.18, 1.83, ease(b, 63.2, 67.65))
    angle = mix(-18, 16, ease(b, 63.3, 67.7))
    sway = 52 * sin((b - 64) * 0.95)
    sides = (-320, 505 + sway, 1045 + sway, 1920)
    for i, (draw_ink, color) in enumerate(
        [(triangle_ink, RED), (circle_ink, YELLOW), (ray_ink, BLUE)]
    ):
        show = ease(b, 63.12 + 0.23 * i, 64.2 + 0.23 * i)
        if not show:
            continue
        left, right = sides[i] + 6, sides[i + 1] - 6
        quad = diagonal_window(left, mix(left, right, show), 0.34)
        c.save()
        c.clipPath(path(quad), True)
        box(c, 0, 0, W, H, color)
        print_layer(c, draw_ink, x, y, zoom, angle, False, b)
        c.restore()
        line(c, *quad[1], *quad[2], MILK, 2.15, 180 * show)
    pass_edge = ease(b, 67.42, 68)
    if pass_edge:
        c.save()
        c.clipPath(path(diagonal_window(-400, mix(-300, 1920, pass_edge), 0.34)), True)
        macro(c, b)
        c.restore()


def macro(c, b):
    idx = bisect_right(MACRO_BEATS[1:-1], b)
    time = ease(b, MACRO_BEATS[idx], MACRO_BEATS[idx + 1])
    x, y = tangent_position(b)
    draw_ink, ground, start_size, end_size, start_turn, end_turn = [
        (triangle_ink, DEEP, 2.3, 2.88, 16, 23),
        (circle_ink, RED, 3.25, 3.73, 12, -8),
        (ray_ink, NIGHT, 4.05, 4.55, 4, 17),
        (triangle_ink, DEEP, 2.92, 2.92, 24, 24),
    ][idx]
    size = mix(start_size, end_size, time)
    angle = mix(start_turn, end_turn, time)
    if idx == 3:
        # Match the moving triangle layer of the incoming full plate before revealing its neighbours.
        radius, spread, phase, _ = flame_pose(b)
        dx, dy, spin = TRI_MOTION
        turn = phase * spin
        tx, ty = radial(0, 0, INRADIUS, degrees(atan2(TANGENT[1], TANGENT[0])) + turn)
        settle = ease(b, 71.25, 71.75)
        x = mix(x, 800 + (spread * dx + tx) * radius / 300, settle)
        y = mix(y, 450 + (spread * dy + ty) * radius / 300, settle)
        size = mix(size, radius / 300, settle)
        angle = mix(angle, turn, settle)
    box(c, 0, 0, W, H, ground)
    print_layer(c, draw_ink, x, y, size, angle, True, b)
    handoff = ease(b, 71.56, 72)
    if handoff:
        c.save()
        c.clipPath(path(diagonal_window(-410, mix(-310, 1910, handoff), 0.40)), True)
        registration(c, b)
        c.restore()


def chase(c, b):
    if b < 60:
        seed(c, b)
    elif b < 63.12:
        fan(c, b)
    elif b < 68:
        slices(c, b)
    else:
        macro(c, b)
