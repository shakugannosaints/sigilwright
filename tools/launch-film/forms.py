"""Paper sequence. Four points become corners, tangent marks and the rhythm of a script."""

from math import cos, pi, sin, sqrt

from ink import (
    COPPER,
    INK,
    PAPER,
    RED,
    TRACE,
    alpha,
    ease,
    frac,
    mix,
    polar,
    pulse,
    rune,
    script,
    strike,
    sweep,
)

SPELL = (0, 6, 13, 17, 22, 15, 5, 10)
R = 200 * sqrt(2)


def register(p, t):
    amount = ease(t, 1.7, 3.6) * (1 - ease(t, 6.8, 7.65))
    if not amount:
        return
    for side in (1, -1):
        with p.at(angle=0 if side == 1 else 180):
            p.line((346, 0), (346 + 580 * amount, 0), COPPER, 1.2)
            p.line((440, -200), (440 + 390 * amount, -200), TRACE)
            p.line((440, 200), (440 + 390 * amount, 200), TRACE)
            for x in (540, 700, 860):
                for y in (-400, -200, 0, 200, 400):
                    p.line((x - 7 * amount, y), (x + 7 * amount, y), COPPER)
                    p.line((x, y - 7 * amount), (x, y + 7 * amount), COPPER)
            for j in range(19):
                k = ease(t, 4.5 + j * 0.05, 5.3 + j * 0.05) * (1 - ease(t, 6.7, 7.35))
                d = 12 + 96 * sin(j * pi / 18) ** 2
                if k > 0:
                    x = 610 + 12 * j
                    p.rect(x, 0, 1.4 + (j % 4 == 0) * 1.8, d * k, RED if j % 6 == 0 else INK)
            p.star(860, 0, 42 * pulse(t, 5.92, 0.82), RED)


def chain(p, t):
    # The four long plates slide over each other, leaving a square of untouched paper.
    opening = sweep(t, 0, 2.7)
    zoom = mix(1.44, 1.03, opening) - 0.095 * ease(t, 3, 5.25)
    chase = sweep(t, 6.88, 8.02)
    zoom *= 1 + 3.45 * chase**2
    rot = -17 * (1 - opening) + 11 * ease(t, 2.5, 4) - 11 * ease(t, 4, 5.95) - 45 * chase
    register(p, t)
    with p.at(angle=rot, zoom=zoom):
        p.c.translate(-400 * chase, 0)
        seed = strike(t, 1.75, 2.12) * (1 - sweep(t, 2.34, 3.1))
        if seed:
            with p.at(angle=-45 * (1 - seed), zoom=seed):
                p.rect(0, 0, 199, 199, RED)
                p.star(0, 0, 145, PAPER)
        for j in range(4):
            a = t - j * 0.5
            k = strike(a, -0.10, 0.26)
            release = ease(t, 2.15 + j * 0.085, 3.32 + j * 0.085)
            with p.at(angle=j * 90):
                # Leading edge lands on the corner on its own beat.
                x = mix(-90, 200, k)
                h = (1 - release) * (85 - 36 * k)
                y = 200 + 120 * (1 - k)
                extent = 200 + 1210 * (1 - release)
                if h > 0.04:
                    p.rect((x - extent) / 2, y + h, (x + extent) / 2, h, INK)
                    p.line((-extent, y + h * 2.22), (x, y + h * 2.22), COPPER, max(1.4, h * 0.084))
                    p.line((-extent, y + h * 2.48), (x, y + h * 2.48), INK, max(1.4, h * 0.036))
                    for l in range(9):
                        xx = x - 36 - l * 18
                        p.line((xx, y + 2 * h), (xx, y + h * (0.76 if l % 4 == 0 else 1.36)), PAPER, 3)
                    p.lozenge(x - 236, y + h, h * 0.42, h * 0.42, RED)
                if k:
                    p.line((-extent, y), (x, y), INK, 6.4)
                # Adjacent quadrants of the same circumcircle appear between the marks.
                g = ease(t, 2.38 + 0.073 * j, 3.1 + 0.073 * j)
                if g > 0:
                    p.ring(R, INK, 7, 45, 90 * g)
                    p.ring(R + 12, COPPER, 1.8, 45, 90 * ease(t, 2.55, 3.62))
                    p.disc(*polar(R, 45 + 90 * g), 10 * (1 - ease(t, 3.12, 3.6)), RED)
                v = R * strike(t, 3.34 + j * 0.09, 4.10 + j * 0.09)
                if v > 0:
                    with p.at(angle=45):
                        ext = v + 600 * pulse(t, 3.33 + j * 0.09, 1.46)
                        p.line((R, -ext), (R, ext), INK, 6)
                        p.line((R - 12, -v * 0.84), (R - 12, v * 0.84), COPPER, 2)
                        p.rect(R, ext, 7, 7, RED)
                        p.rect(R, -ext, 7, 7, RED)
        l = ease(t, 3.94, 5.96)
        if l > 0:
            p.ring(245, INK, 22 * l, -90, l * 360)
            p.ticks(233, 112, 25, PAPER, 3, -90, l)
            p.ring(224, COPPER, 2, 90, -360 * l)
            for j in range(4):
                with p.at(angle=90 * j):
                    m = strike(t, 4.33 + 0.126 * j, 5.29 + 0.126 * j)
                    p.line((-154 * m, 180), (154 * m, 180), INK, 2)
                    p.lozenge(0, 200, 24 * m, 17 * m, RED)
                    p.disc(0, 200, 4 * m, PAPER)
                    p.ring(315, INK, 2, (-10 - 13 * m), 46 * m)
                    p.ring(324, COPPER, 5, -11, 22 * m)
                    p.ring(364, INK, 1, -7, 14 * m)
                    p.line((R, 0), (400, 0), INK, 2)
                    p.star(334, 0, 27 * m, INK)
                    p.lozenge(400, 0, 48 * m, 48 * m, INK)
                    p.lozenge(400, 0, 36 * m, 36 * m, PAPER)
                    p.lozenge(400, 0, 24 * m, 24 * m, RED)
                    p.disc(400, 0, 6 * m, PAPER)
            with p.at(angle=90 * (l - 1) + 6 * (t - 6)):
                p.ring(168, INK, 3, -90, l * 360)
                script(p, 140, 24, 39, INK, 0, SPELL, l)
                p.ring(108, INK, 6, 90, -360 * l)
                p.lozenge(0, 0, 106 * l, 106 * l, INK, 2.5)
                p.rect(0, 0, 74 * l, 74 * l, INK, 3.6)
                p.disc(0, 0, 58 * l, RED)
                p.star(0, 0, 51 * l, PAPER)
        for j in range(4):
            k = strike(t - j * 0.5, -0.10, 0.26)
            hit = pulse(t, j * 0.5 - 0.035, 0.49)
            h = 35 * (1 - ease(t, 1.8, 3.8)) + 16 + 10 * hit
            with p.at(angle=j * 90):
                x = mix(-90, 200, k)
                y = 200 + 120 * (1 - k)
                if k:
                    p.disc(x, y, h * k + 4, PAPER)
                    p.disc(x, y, h * k, RED)
                    p.disc(x, y, 5 * k + 13 * hit, PAPER)
                if hit:
                    p.disc(x, y, h + hit * 65, alpha(RED, hit), 2)
                mark = pulse(t, 3.47 + 0.095 * j, 1.14)
                if mark:
                    p.disc(200, 200, h + mark * 47, RED, 2)
        # The camera rides the outermost red contact until it fills the cut.
        if t > 7.36:
            h = 24 + 420 * sweep(t, 7.48, 8)
            p.lozenge(400, 0, h, h, RED)
    p.star(0, 0, 365 * sweep(t, 7.80, 8.10), PAPER)


def seal(p, x, y, code, h, angle, base, accent):
    if h < 1:
        return
    with p.at(x, y, angle, h / 100):
        rune(p, code, 95, base, 6)
        p.ring(57, base, 1.8, -104, 208)
        p.ring(57, base, 1.8, 116, 140)
        p.disc(*polar(57, -104), 4.5, accent)
        p.lozenge(-57, 0, 6, 6, accent)
        p.ring(62, accent, 1.1, -45, 88)


def script_scene(p, t):
    # A single stamp unfolds into parallel staffs. The central staff bends into a ring.
    if t < 9:
        p.c.clear(RED)
        out = sweep(t, 8.23, 9)
        for side in (1, -1):
            p.rect(0, side * (1270 - 980 * out), 1500, 320, PAPER)
        a = sweep(t, 7.80, 8.10) * (1 - sweep(t, 8.32, 9))
        p.star(0, 0, 365 * a, PAPER)
        p.rect(0, 0, 96 * pulse(t, 8, 0.92), 96 * pulse(t, 8, 0.92), INK)
        if t < 8.52:
            return
    enter = sweep(t, 8.52, 9.52)
    bend = sweep(t, 11.36, 13.5)
    scatter = ease(t, 10.04, 11.0) * (1 - ease(t, 11.12, 12.24))
    agree = sweep(t, 13.25, 14.34)
    vanish = sweep(t, 15.26, 16.46)
    rotation = -10 * ease(t, 8.55, 9.56) + 17 * ease(t, 10, 11.9) - 7 * bend
    with p.at(angle=rotation, zoom=mix(1.57, 1, enter)):
        if bend < 1:
            for i in (-2, -1, 0, 1, 2):
                speed = (-1) ** i
                k = ease(t, 8.5 + abs(i) * 0.23, 9.31 + abs(i) * 0.23) * (1 - ease(t, 11.35, 12.58))
                if not k:
                    continue
                y = i * (232 + 54 * scatter + 430 * (1 - k))
                pos = speed * (
                    530 * (1 - enter)
                    - 170 * ease(t, 9.44, 10.12)
                    - 170 * ease(t, 10.37, 11.14)
                    - 170 * ease(t, 11.5, 12.2)
                )
                tall = 96 if i == 0 else 89
                if abs(i) == 1:
                    p.rect(0, y, 1380, tall, INK)
                for sign in (-1, 1):
                    extent = 1400 * k * (1 - ease(t, 9.97, 10.62)) if i == 0 else 1400
                    p.line((-extent, y + sign * (tall + 9)), (extent, y + sign * (tall + 9)), COPPER, 1.5)
                    p.line((-extent, y + sign * tall), (extent, y + sign * tall), INK, 2.6)
                if i == 0:
                    continue
                for j in range(-10, 11):
                    x = j * 170 + pos
                    if abs(x) > 1240:
                        continue
                    accent = RED if (i + j) % 5 == 0 else (PAPER if abs(i) == 1 else INK)
                    h = 83 + 30 * scatter * cos(j * pi / 2 + t * 3 + i * pi)
                    seal(p, x, y, SPELL[(j + 3 * i) % 8], h, 180 * scatter + 45 * (1 - enter), accent, RED)
                    p.lozenge(x + 85, y, 6, 6, COPPER)
        shift = 530 * (1 - enter) - 170 * ease(t, 9.44, 10.12) - 170 * ease(t, 10.37, 11.14)
        # Lift the two ends of the row until they meet at the top of the page.
        for i in range(-12, 12):
            ind = (i + 12) % 6
            angle = 90 - i * 15 * bend + 52 * bend - 52 * agree + 90 * ease(t, 14.0, 16.08)
            # Bend the staff on a circle of decreasing radius. Linear interpolation
            # of each endpoint would send the two halves through one another.
            if bend > 1e-5:
                radius = mix(170 * 12 / pi, 388, bend) / bend
                x, y = polar(radius + 19 * bend * sin(i * pi / 2) * (1 - agree), angle)
                x -= radius * (1 - bend) * cos((90 + 52 * bend) * pi / 180)
                y -= radius - 388 * bend
            else:
                x, y = i * 170, 0
            u = (1 - bend) * (0.68 + 0.32 * cos(t * 4 + i * 0.8))
            x += (340 + shift) * (1 - bend)
            y += 55 * scatter * sin(i * pi * 0.36 + t * 4) * (1 - bend)
            if abs(x) > 1280:
                continue
            sz = mix(117 - 8 * scatter, 62, bend) * enter
            if bend > 0.99:
                sz *= 1 - sweep(t, 15.14 + ind * 0.083, 16.00 + ind * 0.083)
            master = ind == 0
            if master:
                p.disc(x, y, sz * 0.72, RED)
            seal(
                p,
                x,
                y,
                SPELL[ind],
                sz,
                angle - 90 + u * scatter * 90,
                PAPER if master else INK,
                COPPER if not master else PAPER,
            )
        if bend > 0:
            for j in range(4):
                with p.at(angle=j * 90 + 52 * (1 - agree) + 90 * ease(t, 14.0, 16.08)):
                    k = ease(t, 12.49 + 0.09 * j, 13.92 + 0.09 * j) * (1 - vanish)
                    p.ring(447, INK, 5, 4, k * 82)
                    p.ring(461, COPPER, 2, -22, k * 92)
                    p.ring(335, INK, 2, 0, k * 84)
                    p.line((0, 0), (388 * k, 0), COPPER, 1.4)
                    p.lozenge(447, 0, 13 * k, 13 * k, INK)
                    idx = ease(t, 12.12 + 0.104 * j, 13.68 + 0.104 * j)
                    # An open chevron has the same strokes as house 'amp'.
                    with p.at(0, -(274 - 70 * agree - 204 * vanish), angle=45 * (1 - idx)):
                        edge = 204 * idx
                        p.poly([(-edge, edge), (0, 0), (edge, edge)], INK, 9 + 7 * agree, False)
                        if k:
                            p.poly([(-edge, edge + 36), (0, 36), (edge, edge + 36)], RED, 5 * k, False)
                        p.disc(0, 0, 16 * idx, RED)
                    p.ring(278, INK, 14 * k, 12, 66 * k)
                    p.ring(261, COPPER, 2, 12, 66 * k)
            p.disc(0, 0, 114 * agree * (1 - vanish), PAPER)
            p.star(0, 0, 87 * agree * (1 - vanish), RED)
    if t >= 16.0:
        # The four right angles simplify to one cross, and are redrawn as a single circle.
        k = sweep(t, 16, 16.63)
        if k:
            p.disc(0, 0, 323 * k, PAPER)
            h = 204 * (1 - ease(t, 16.52, 17.48))
            p.line((-h, 0), (h, 0), INK, 12)
            p.line((0, -h), (0, h), INK, 12)
            p.disc(0, 0, 16 + 24 * pulse(t, 16.35, 0.72), RED)
        for j in range(4):
            g = ease(t, 16.44 + j * 0.075, 17.58 + j * 0.075)
            a = j * 90
            p.ring(204, INK, 10, a, 90 * g)
            p.disc(*polar(204, a + 90 * g), 16 * ease(t, 16.3, 16.52), RED)
