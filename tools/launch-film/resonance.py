"""An intersection becomes a new fourfold negative space."""

from math import sqrt

import skia

from ink import COPPER, INK, PAPER, RED, alpha, box, ease, mix, polar, pulse, rune, strike, sweep

GAP = 400


def lens(p, t):
    split = sweep(t, 18, 19.76)
    tilt = ease(t, 19.35, 21.4)
    retract = sweep(t, 20.96, 22.47)
    z = 1 - retract
    r = mix(204, 349, split) - 145 * retract
    d = (170 * split + 83 * tilt) * z
    a = -21 * split + 66 * tilt + 45 * retract
    fill = ease(t, 18.28, 19.47) * z
    draw = ease(t, 18.83, 20.22) * z
    with p.at(angle=a):
        if fill > 0:
            # Clip two circles successively to keep only their shared lens.
            with p.at():
                for s in (1, -1):
                    path = skia.Path()
                    path.addCircle(s * d, 0, r - 6)
                    p.c.clipPath(path, doAntiAlias=True)
                p.rect(0, 0, r, r, alpha(RED, fill))
                with p.at(angle=-2 * a):
                    for j in range(-24, 25):
                        x = 16 * j
                        p.line(
                            (x, -r), (x, r), alpha(PAPER, draw), 3 + 3 * pulse(t, 19.69 + 0.014 * j, 0.5)
                        )
        if draw:
            for j in range(4):
                with p.at(angle=j * 90):
                    x = (r + d) if j % 2 == 0 else sqrt(r * r - d * d)
                    p.line((x, 0), (x + 780 * draw, 0), INK, 3)
                    p.line((x, 10), (x + 324 * draw, 10), COPPER, 1)
                    for n in range(1, 13):
                        p.lozenge(
                            x + 26 * n,
                            0,
                            7 * draw,
                            (7 + 4 * (n % 3 == 0)) * draw,
                            RED if n % 3 == 0 else INK,
                        )
        for side in (1, -1):
            with p.at(x=side * d, angle=90 * (1 - side)):
                if split > 0.001 or side == -1:
                    p.ring(r, INK, 10)
                p.ring(r - 18, COPPER, 2, -90, 360 * draw)
                p.ring(r + 16, INK, 2, 99, -198 * draw)
                p.ring(r + 43, RED, 6, -64, 128 * draw)
                p.ticks(r + 53, 144, 23, INK, 2, -65, draw * 130 / 360)
                k = strike(t, 19.61, 20.34) * z
                if k:
                    for j in range(-3, 4):
                        with p.at(*polar(r - 57, 20 * j), angle=90 + j * 20 + 90 * (1 - k)):
                            rune(p, 3 * j + 13, 50 * k, INK, 3.8)
                    p.disc(0, 0, 73 * k, INK)
                    p.ring(86, COPPER, 2, -90, k * 360)
                    p.star(0, 0, 62 * k, PAPER)
                    p.disc(0, 0, 9 * k, RED)
                p.disc(r, 0, 16 + 12 * pulse(t, 19.84, 0.56), RED)
        for s in (1, -1):
            y = s * sqrt(r * r - d * d)
            p.disc(0, y, 16 + 20 * draw, RED)
            p.lozenge(0, y, 22 * draw, 22 * draw, PAPER)
        p.disc(0, 0, 16 + 33 * draw, RED)
        p.star(0, 0, 41 * draw, PAPER)


def satellite(p, j, t, r, rounding):
    """A single square seal at a point of the parent ring, with four different houses."""
    detail = 1 - sweep(t, 23.96 + 0.052 * j, 25.08 + 0.052 * j)
    with p.at(angle=45):
        p.c.drawRoundRect(box(0, 0, r), r * rounding, r * rounding, p.p(INK))
        if not detail:
            return
        with p.at(zoom=r / 158):
            if detail < 1:
                clip = skia.Path()
                clip.addCircle(0, 0, 218 * detail)
                p.c.clipPath(clip, doAntiAlias=True)
            p.ring(152, COPPER, 2)
            p.ring(144, PAPER, 3.6)
            p.ring(103, PAPER, 2)
            p.ticks(110, 72, 26, PAPER, 3, 58 * (1 - detail) + (t - 22) * 14)
            p.rect(0, 0, 71, 71, PAPER, 3)
            p.lozenge(0, 0, 102, 102, RED, 3)
            p.ring(53, RED, 5)
            for i in range(4):
                with p.at(angle=i * 90):
                    p.disc(0, 101, 9, RED)
                    p.disc(0, 101, 3, PAPER)
                    p.star(0, 70, 14, PAPER)
            with p.at(angle=-45 - j * 90):
                rune(p, (10, 16, 4, 19)[j], 76, PAPER, 5)


def resonance(p, t):
    # The four cardinal points swing through 45 degrees to carry subsidiary rings.
    grow = sweep(t, 21.55, 22.98)
    rounding = sweep(t, 23.63, 25.5)
    dismiss = sweep(t, 23.89, 25.21)
    close = ease(t, 25.51, 25.985)
    zoom = 1 - 0.26 * ease(t, 21.5, 23.32) + 0.26 * rounding
    if close:
        # Ink flows past the outside of all four circular contacts only.
        for j in range(4):
            with p.at(angle=90 * j):
                p.disc(GAP, GAP, GAP + 650 * close, INK)
        p.star(0, 0, GAP, PAPER)
        return
    with p.at(zoom=zoom):
        if grow > 0:
            with p.at(angle=-22 * (1 - grow) + 22 * pulse(t, 22.89, 1.35)):
                for s in (1, -1):
                    with p.at(angle=90 * (1 - s)):
                        k = grow * (1 - dismiss)
                        p.line((146, 0), (146 + 1400 * k, 0), COPPER, 2)
                        p.ring(568, INK, 5, -28, 56 * k)
                        p.ring(593, COPPER, 2, 41, -82 * k)
                        p.ticks(596, 216, 26, INK, 2, -36, 0.2 * k)
                        for x in range(3):
                            p.lozenge(668 + 78 * x, 0, 36 * k, 36 * k, INK, 2.7)
                            p.star(668 + 78 * x, 0, 26 * k, RED)
                        p.disc(927, 0, 17 * k, RED)
        if t < 22.47:
            lens(p, t)
        if t >= 22.47 and dismiss < 1:
            with p.at(zoom=1 - dismiss):
                p.ring(204, INK, 10)
                for j in range(4):
                    p.disc(*polar(204, j * 90), 16, RED)
                p.disc(0, 0, 16, RED)
        if grow:
            with p.at(angle=45 * (1 - grow) + 22 * pulse(t, 22.89, 1.35)):
                for j in range(4):
                    k = strike(t, 21.83 + 0.115 * j, 23.37 + 0.115 * j)
                    if not k:
                        continue
                    r = mix(160, GAP, rounding) * k
                    d = mix(144 + 155 * k, GAP, rounding)
                    with p.at(angle=90 * j):
                        with p.at(d, d):
                            satellite(p, j, t, r, rounding)
        if grow and dismiss < 1:
            with p.at(angle=30 * (1 - grow) - 90 * dismiss, zoom=1 - dismiss):
                p.ring(188, COPPER, 2, -90, 360 * grow)
                p.lozenge(0, 0, 204 * grow, 204 * grow, INK, 6)
                p.rect(0, 0, 144 * grow, 144 * grow, INK, 3)
                p.disc(0, 0, 121 * grow, RED)
                p.star(0, 0, 108 * grow, PAPER)
