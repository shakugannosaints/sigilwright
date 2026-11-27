"""The ribbon prints eight native sectors. The following tracer stays on those paths."""

from math import atan2, cos, degrees, radians, sin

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
    box,
    circle,
    arc,
    ticks,
    line,
    path,
    poly,
    radial,
    disk_path,
    wind,
)
from plates import cut_disc, paper_marks
from timeline import LANDINGS

WARD = 307
PORT_ANGLES = tuple(degrees(atan2(y, x)) for x, y, r in PORTS)
ENTRY_ANGLE, EXIT_ANGLE = PORT_ANGLES[7], PORT_ANGLES[5]


def printed_sectors(b):
    """A sector starts inside its arriving die and spreads across the receiving paper."""
    mask = skia.Path()
    for rank, contact in enumerate(LANDINGS):
        if b < contact:
            break
        index = 7 - rank
        nx, ny, r = PORTS[index]
        radius = WARD * 1.19
        wedge = skia.Path()
        wedge.moveTo(0, 0)
        wedge.arcTo(
            skia.Rect.MakeLTRB(-radius, -radius, radius, radius),
            PORT_ANGLES[index] - 22.5,
            45,
            False,
        )
        wedge.close()
        bloom = ease(b, contact, contact + 0.73)
        if bloom < 1:
            wet = disk_path(nx * WARD, ny * WARD, mix(r * WARD + 6.5, WARD * 0.82, bloom))
            wedge = skia.Op(wedge, wet, skia.PathOp.kIntersect_PathOp)
        mask.addPath(wedge)
    return mask


def carrier(s, bend):
    """Position, direction and apparent width around the peel point, in ribbon coordinates."""
    angle = radians(-16)
    x, y = s * cos(angle), s * sin(angle)
    if s <= 0 or bend == 0:
        return x, y, angle, 1.0
    radius = 109.0
    turn = radians(66) * bend
    bent = min(s, radius * turn)
    end = angle - bent / radius
    rest = s - bent
    x = radius * (sin(angle) - sin(end)) + rest * cos(end)
    y = radius * (cos(end) - cos(angle)) + rest * sin(end)
    return x, y, end, 1 - 0.81 * bend * ease(s, 0, 123)


def ribbon_surface(c, lo, hi, width, bend, rail):
    # Sample both sides of the bend along the same carrier curve as the moving holes.
    middle = sorted({lo, hi, *(v for v in range(-2200, 2201, 17) if lo < v < hi)})
    sides = [[], []]
    for s in middle:
        x, y, angle, foreshorten = carrier(s, bend)
        nx, ny = -sin(angle) * width * foreshorten / 2, cos(angle) * width * foreshorten / 2
        sides[0].append((x + nx, y + ny))
        sides[1].append((x - nx, y - ny))
    poly(c, sides[0] + sides[1][::-1], YELLOW)
    for side in sides:
        c.drawPath(path(side, False), ink(NIGHT, 230 * rail, 3.5))
    inner = []
    for s in middle:
        x, y, angle, foreshorten = carrier(s, bend)
        edge = width * 0.39 * foreshorten
        inner.append((x - sin(angle) * edge, y + cos(angle) * edge))
    c.drawPath(path(inner, False), ink(RUST, 165 * rail, 1.5))


def wet_face(c, x, y, r, amount):
    circle(c, x, y, r, DEEP, alpha=246 * amount)
    arc(c, x, y, r - 2.7, -152, 114, YELLOW, 1.5, 215 * amount)


def inked_die(c, x, y, rr, angle, i, seat):
    """The ink on the carrier resolves to the exact native face before it is transferred."""
    bounds = skia.Rect.MakeLTRB(x - rr - 8, y - rr - 8, x + rr + 8, y + rr + 8)
    if seat < 1:
        c.saveLayerAlpha(bounds, round(255 * (1 - seat)))
        c.clipPath(disk_path(x, y, rr), True)
        circle(c, x, y, rr, DEEP if i % 3 else NIGHT)
        poly(
            c,
            [(x, y), radial(x, y, rr * 1.6, angle), radial(x, y, rr * 1.6, angle + 25)],
            RED if i % 2 else VIOLET,
        )
        for k in range(4):
            line(c, x, y, *radial(x, y, rr, angle + k * 90), MILK, 2.1)
            arc(
                c,
                x,
                y,
                rr * (0.62 + 0.08 * k),
                angle + 23,
                99,
                (RED, YELLOW, PERI, MILK)[k],
                3.3 if k == 1 else 1.35,
            )
        ticks(c, x, y, rr * 0.84, 18, angle + 75, PERI, 4.7, 220, 1, 120)
        circle(c, x, y, 2.8, YELLOW)
        c.restore()
        arc(c, x, y, rr + 4, 20, 217, NIGHT, 1.5, 255 * (1 - seat))
    if seat > 0:
        nx, ny, nr = PORTS[i]
        c.saveLayerAlpha(bounds, round(255 * seat))
        c.clipPath(disk_path(x, y, rr + 6.5), True)
        c.translate(x, y)
        c.rotate(-90 - PORT_ANGLES[i])
        scale = rr / (WARD * nr)
        c.scale(scale, scale)
        c.translate(-nx * WARD, -ny * WARD)
        wet_face(c, nx * WARD, ny * WARD, nr * WARD, 1)
        wind(c, 0, 0, WARD)
        c.restore()


def belt(c, b):
    box(c, 0, 0, W, H, BLUE)
    if b < 8.8:
        c.saveLayerAlpha(skia.Rect.MakeWH(W, H), round(255 * (1 - ease(b, 8, 8.8))))
        cut_disc(c, 8)
        c.restore()
    setup = ease(b, 13.9, LANDINGS[0])
    pan = ease(b, 15.1, 20.4)
    nip_x, nip_y = mix(1300, 800, pan), mix(281, 450 - WARD * 0.5, pan)
    step = sum(ease(b, a + 0.085, z) for a, z in zip(LANDINGS, LANDINGS[1:]))
    wheel_rotation = -45 * (1 + step)

    mag = ease(b, 11.45, 12.45) * (1 - ease(b, 13.85, 15.65))
    c.save()
    c.translate(873, 438)
    c.scale(1 + 0.87 * mag, 1 + 0.87 * mag)
    c.rotate(-5.5 * mag)
    c.translate(-873, -438)
    back = ease(b, 8.1, 11.1) * (1 - ease(b, 16, 18.2))
    if back:
        retreat = ease(b, 14.05, 16.25)
        x = mix(1525, 1284, out(b, 8.1, 15)) + 460 * retreat
        y = -148 - 600 * retreat
        circle(c, x, y, 477, RED, alpha=255 * back)
        arc(c, x, y, 489, 17, 159, MILK, 1.65, 160 * back)
        ticks(c, x, y, 477, 54, 20, MILK, 13, 170 * back, 1.25, 126)
        arc(c, 82, 955, 369, 190, 165, PERI, 1.45, 168 * back)
        arc(c, 82, 955, 355, 190, 165, PERI, 1.1, 103 * back)
    if b >= LANDINGS[0]:
        c.save()
        c.translate(nip_x, nip_y + WARD * 0.5)
        c.rotate(wheel_rotation)
        if b < LANDINGS[-1] + 0.73:
            c.clipPath(printed_sectors(b), True)
        for rank, contact in enumerate(LANDINGS):
            if contact <= b < contact + 1.4:
                nx, ny, nr = PORTS[7 - rank]
                wet_face(
                    c, nx * WARD, ny * WARD, nr * WARD, 1 - ease(b, contact + 0.32, contact + 1.4)
                )
        wind(c, 0, 0, WARD)
        c.restore()

    pitch = 181 + 17 * sin((b - 8) * 0.55)
    lead = 3.5 * pitch + 60 * sin((b - 8) * 0.67)
    angle = radians(-16)
    x = mix(800 + cos(angle) * lead, nip_x, setup)
    y = mix(450 + sin(angle) * lead, nip_y, setup)
    pitch = mix(pitch, 160, setup)
    rr = mix(63, WARD * PORTS[0][2], setup)
    width = mix(144 + 67 * ease(b, 8.1, 10.1), 104, setup)
    release = 1390 * ease(b, LANDINGS[-1], 23.4)
    lo = (step - 7) * pitch - mix(560, 75, setup) + release
    hi = step * pitch + 560 + release
    c.save()
    c.translate(x, y)
    holes = skia.Path()
    carried = []
    for rank, contact in enumerate(LANDINGS):
        i = 7 - rank
        local = (step - rank) * pitch
        px, py, _, _ = carrier(local, setup)
        size = rr * out(b, 8.15 + 0.3 * i, 9.05 + 0.3 * i)
        if b < contact and size > 0.7:
            seat = ease(b, contact - 0.40, contact)
            holes.addCircle(px, py, size + 6.5 * seat)
            carried.append((i, px, py, size, seat))
    # The same perforation continues around the peel with its ink left on the wheel.
    for rank, contact in enumerate(LANDINGS):
        if b < contact:
            break
        s = (step - rank) * pitch + release
        px, py, a, foreshorten = carrier(s, setup)
        slit = disk_path(0, 0, rr + 6.5)
        matrix = skia.Matrix()
        matrix.setScale(1, foreshorten)
        matrix.postRotate(degrees(a))
        matrix.postTranslate(px, py)
        slit.transform(matrix)
        holes.addPath(slit)
    c.save()
    c.clipPath(holes, skia.ClipOp.kDifference, True)
    ribbon_surface(c, lo, hi, width, setup, ease(b, 8, 8.45))
    c.restore()
    for i, px, py, size, seat in carried:
        a = -90 + 45 * i + (b - 8 - i * 0.44) * 66
        inked_die(c, px, py, size, a, i, seat)
    c.restore()
    c.restore()


def annulus(c, outer, inner, a, sweep, color, alpha=255):
    if sweep <= 0.001:
        return
    shape = skia.Path()
    shape.moveTo(*radial(0, 0, outer, a))
    shape.arcTo(skia.Rect.MakeLTRB(-outer, -outer, outer, outer), a, sweep, False)
    shape.lineTo(*radial(0, 0, inner, a + sweep))
    shape.arcTo(skia.Rect.MakeLTRB(-inner, -inner, inner, inner), a + sweep, -sweep, False)
    shape.close()
    c.drawPath(shape, ink(color, alpha))


def circulation(c, b):
    # One point follows a native ray, its intersection with the ward, and a second ray back.
    inward = ease(b, 33.05, 36.65)
    angle = mix(ENTRY_ANGLE, EXIT_ANGLE, ease(b, 28.25, 33.05))
    distance = 300 * ease(b, 23.4, 28.25) * (1 - inward)
    tip = radial(0, 0, distance, angle)
    pull = ease(b, 35.35, 39.5)
    zoom = mix(WARD / 300, 2.85, ease(b, 23.4, 27.25))
    zoom = mix(zoom, 2.38, ease(b, 29.5, 32.85))
    zoom = mix(zoom, 246 / 300, pull)
    sx = mix(mix(800, 922, ease(b, 24, 28.25)), 510, pull)
    sy = mix(450, 405, ease(b, 25.2, 28.25) * (1 - pull))
    roll = 11 * ease(b, 25.5, 29) * (1 - ease(b, 32, 36.7))
    paper = ease(b, 36.3, 39.55)
    vivid = ease(b, 23.4, 25)
    box(c, 0, 0, W, H, BLUE)
    c.save()
    c.translate(sx, sy)
    c.rotate(roll)
    c.scale(zoom, zoom)
    c.translate(-tip[0], -tip[1])
    # These panels are bounded by the actual 15-degree spokes. Each one fills as the tip passes.
    for i in range(6):
        start = ENTRY_ANGLE + 15 * i
        sweep = min(15, max(0, angle - start))
        color = (RED, DEEP, YELLOW, RED, VIOLET, DEEP)[i]
        annulus(c, 296, 146 + (i % 3) * 19, start, sweep, color, 245 * vivid)
        annulus(c, 289, 282, start, sweep, NIGHT, 170 * vivid)
        for j in range(3):
            arc(c, 0, 0, 253 + j * 5, start, sweep, MILK, 1.0, 155 * vivid)
    # Ink in the two bores briefly forms opposite crescents against the original crosshairs.
    for idx, start, stop in [(7, 24.6, 28.3), (5, 32.25, 36.25)]:
        nx, ny, nr = PORTS[idx]
        px, py, pr = 300 * nx, 300 * ny, 300 * nr
        wet = ease(b, start, start + 0.75) * (1 - ease(b, stop - 0.9, stop))
        if wet:
            c.save()
            c.clipPath(disk_path(px, py, pr - 1), True)
            circle(c, px, py, pr, RUST, alpha=255 * wet)
            circle(c, px + pr * 0.46, py - pr * 0.2, pr * 0.88, RED, alpha=255 * wet)
            for j in range(4):
                arc(
                    c,
                    px,
                    py,
                    pr - 3 - j * 2.3,
                    -135 + 24 * (b - start),
                    95,
                    YELLOW,
                    0.85,
                    200 * wet,
                )
            c.restore()
    wind(c, 0, 0, 300)
    if vivid:
        outbound = 300 * ease(b, 23.4, 28.25)
        line(c, 0, 0, *radial(0, 0, outbound, ENTRY_ANGLE), YELLOW, 3.7, 245 * vivid)
        arc(c, 0, 0, 300, ENTRY_ANGLE, angle - ENTRY_ANGLE, YELLOW, 5.1, 255 * vivid)
        arc(c, 0, 0, 310, ENTRY_ANGLE, max(0, angle - ENTRY_ANGLE - 4), PINK, 1.4, 229 * vivid)
        if inward:
            line(c, *radial(0, 0, 300, EXIT_ANGLE), *tip, YELLOW, 3.7, 245 * vivid)
        circle(c, *tip, 6.6, NIGHT, alpha=255 * vivid)
        circle(c, *tip, 3.7, YELLOW, alpha=255 * vivid)
        circle(c, *tip, 1.35, MILK, alpha=255 * vivid)
    if paper:
        radius = 1680 * paper
        c.save()
        c.clipPath(disk_path(0, 0, radius), True)
        circle(c, 0, 0, radius + 2, MILK)
        wind(c, 0, 0, 300, 1, sweep=0, sweep_alpha=ease(b, 37.8, 39.6))
        c.restore()
        arc(c, 0, 0, radius + 2, 0, 360, YELLOW, 2.2, 210 * (1 - paper))
    c.restore()
    paper_marks(c, ease(b, 37.9, 39.6))
