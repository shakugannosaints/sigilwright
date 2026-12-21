"""Nocturne. Follow a point from the centre to a single satellite and back out."""

from functools import lru_cache
from math import pi, sin

import skia

from ink import (
    BRASS,
    CYAN,
    GOLD,
    IVORY,
    NIGHT,
    Pen,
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
from forms import SPELL
from resonance import GAP

BLUE = 0xFF112741
TEAL = 0xFF246073


def glow(p, x, y, r, col, power):
    if power > 0.002 and r > 0:
        p.c.drawCircle(
            x,
            y,
            r,
            skia.Paint(
                Shader=skia.GradientShader.MakeRadial(
                    (x, y), r, [alpha(col, power), alpha(col, power * 0.28), alpha(col, 0)], [0, 0.42, 1]
                )
            ),
        )


def gem(p, x, y, r):
    if r < 0.2:
        return
    p.lozenge(x, y, r, r, GOLD)
    p.lozenge(x, y, 0.76 * r, 0.76 * r, NIGHT)
    p.lozenge(x, y, 0.5 * r, 0.5 * r, CYAN)


def aperture(p, t):
    # The first cyan contour has precisely the same four centres as the black circles.
    a = sweep(t, 26.17, 27.81)
    q = ease(t, 26.05, 27.46)
    open_up = ease(t, 27.22, 28.86)
    if open_up < 1:
        for j in range(4):
            with p.at(angle=90 * j):
                k = ease(t, 26.12 + j * 0.08, 27.4 + j * 0.08)
                d = GAP + 167 * open_up
                with p.at(d, d):
                    v = 1 - open_up
                    p.ring(GAP, alpha(GOLD, v), 4.8, 180 - 106 * a, 302 * a)
                    p.ring(GAP + 15, alpha(IVORY, v), 1.5, 180, 90 * k)
                    p.ring(GAP - 21, alpha(BRASS, v), 3, 270, -90 * k)
                    p.ticks(GAP - 71, 156, 38, alpha(GOLD, v), 3, 180, k * 0.25)
                    p.disc(*polar(GAP, 180 + 90 * k), 9 * k * v, CYAN)
            with p.at(angle=90 * j + 45):
                p.line((190, 0), (190 + 1042 * q, 0), alpha(GOLD, 0.62 * (1 - open_up)), 2)
                p.star(365 + 480 * open_up, 0, 49 * q * (1 - open_up), GOLD)
    h = mix(GAP, 65, a) + 19 * pulse(t, 26, 0.55)
    glow(p, 0, 0, 520 - 302 * a, CYAN, 0.23 * q * (1 - open_up))
    p.star(0, 0, h, CYAN)
    p.star(0, 0, h * ease(t, 26.48, 27.29) * 0.64, NIGHT)
    p.star(0, 0, h * ease(t, 26.73, 27.66) * 0.38, IVORY)


def heart(p, t):
    # Four gold plates close around the remaining aperture.
    a = ease(t, 26.73, 28.34)
    h = sweep(t, 27.19, 29.98)
    final = sweep(t, 32.76, 35.86)
    if not a:
        return
    p.ring(91, GOLD, 2.4, -90, 360 * a)
    p.ring(126, GOLD, 7.2, 90, -360 * a)
    p.ring(134, BRASS, 1, 90, -360 * a)
    with p.at(angle=-90 * (1 - h) + 45 * final):
        for j in range(4):
            with p.at(angle=j * 90):
                p.ring(110, GOLD, 12, -35 * a, 70 * a)
                p.ring(110, NIGHT, 4, -35 * a, 70 * a)
                p.disc(*polar(110, 45), 6 * a, CYAN)
                p.line((91, 0), (91 + 118 * a, 0), GOLD, 2.4)
                p.star(163, 0, 25 * a, IVORY)
        if h:
            p.ring(212, GOLD, 3, 90, 360 * h)
            p.ring(225, BRASS, 1.5, -90, -360 * h)
            p.rect(0, 0, 149 * h, 149 * h, IVORY, 3)
            p.lozenge(0, 0, 211 * h, 211 * h, GOLD, 4.5)
            for i in range(8):
                with p.at(angle=45 * i):
                    gem(p, 211, 0, 18 * h)
                    p.line((241, 0), (241 + 55 * h, 0), GOLD, 2.2)
                    p.star(274, 0, 19 * h, CYAN)
    if not h:
        return
    p.ring(256, TEAL, 19, -90, 360 * h)
    p.ring(266, GOLD, 1.8, -90, 360 * h)
    p.ring(246, GOLD, 1.8, -90, 360 * h)
    p.ticks(247, 144, 18, GOLD, 2, -90 + 45 * h + 45 * final, h)
    p.ring(293, BRASS, 2, 0, 360 * h)
    p.ring(355, GOLD, 5, 0, -360 * h)
    p.ring(363, GOLD, 1.3, 0, 360 * h)
    with p.at(angle=62 * (1 - h) - 11 * (t - 30) - 45 * final):
        script(p, 324, 40, 41, IVORY, -90, SPELL, h)
        for i in range(8):
            with p.at(angle=45 * i + 23):
                p.ring(375, GOLD, 5.5, -15, 30 * h)
                p.ring(385, BRASS, 1.7, -15, 30 * h)
                p.star(375, 0, 14 * h, IVORY)
    if final:
        with p.at(angle=(1 - final) * 44):
            for j in range(4):
                with p.at(angle=90 * j):
                    # A band with a cut-out, swept between pairs of registration diamonds.
                    p.ring(417, GOLD, 27, 8, 74 * final)
                    p.ring(417, NIGHT, 19, 8, 74 * final)
                    p.ring(417, GOLD, 2, 8, 74 * final)
                    for i in range(11):
                        k = frac(74 * final - 4 - i * 6.6, 0, 3)
                        if k:
                            with p.at(angle=12 + 6.6 * i):
                                p.lozenge(417, 0, 10 * k, 10 * k, GOLD)
                                p.disc(417, 0, 3.8 * k, NIGHT)
                    p.ring(447, GOLD, 2.5, 0, 90 * final)
                    p.ring(467, BRASS, 1.5, 20, 50 * final)
                    p.ticks(453, 256, 13, GOLD, 2, 20, 50 / 360 * final)
                    p.line((364, 0), (364 + 148 * final, 0), GOLD, 3)
                    gem(p, 417, 0, 40 * final)
                    p.star(490, 0, 23 * final, IVORY)
                    p.disc(515, 0, 5 * final, CYAN)
                    with p.at(angle=45):
                        p.line((391, 0), (391 + 116 * final, 0), GOLD, 2)
                        p.lozenge(447, 0, 53 * final, 33 * final, NIGHT)
                        p.lozenge(447, 0, 53 * final, 33 * final, GOLD, 2.5)
                        p.star(447, 0, 29 * final, CYAN)


def satellite(p, t, side):
    h = strike(t, 29.93, 31.5)
    a = sweep(t, 30.15, 32.18)
    inlay = ease(t, 31.33, 33.67)
    turn = 29 * (t - 30) - 88 * a
    if not h:
        return
    with p.at(zoom=h):
        p.disc(0, 0, 178, NIGHT)
        p.ring(179, GOLD, 4.5)
        p.ring(168, BRASS, 2.5)
        p.ring(98, GOLD, 2.8)
        p.ticks(152, 96, 13, GOLD, 2.2, 0, a)
        with p.at(angle=turn):
            p.lozenge(0, 0, 211 * a, 211 * a, GOLD, 3.5)
            p.rect(0, 0, 104 * a, 104 * a, GOLD, 2)
            for i in range(4):
                with p.at(angle=90 * i):
                    p.ring(193, IVORY, 1.8, 6, a * 78)
                    gem(p, 193, 0, 15 * a)
                    p.disc(*polar(179, 45), 10 * a, GOLD)
                    p.star(*polar(179, 45), 9 * a, NIGHT)
        with p.at(angle=-turn):
            for j in range(4):
                with p.at(angle=90 * j + 45):
                    with p.at(0, -51 * a):
                        p.ring(44, GOLD, 3.5, -90, a * 360)
                        p.ring(38, BRASS, 1.6, -90, -a * 360)
                        p.star(0, -20, 13 * a, CYAN)
                    p.ring(111, GOLD, 2, 18, 54 * a)
                    p.ring(137, GOLD, 2, 18, 54 * a)
                    p.disc(0, 126, 20 * a, BLUE)
                    p.disc(0, 126, 20 * a, GOLD, 1.5)
                    with p.at(0, 126):
                        rune(p, (j * 6 + side) % 24, 25 * a, IVORY, 1.8)
                    with p.at(angle=45):
                        for i in range(-3, 4):
                            k = inlay * (13 - abs(i) * 2)
                            p.lozenge(0 + i * 9, 125 - i * i * 0.4, 3 * inlay, k, GOLD)
        p.disc(0, 0, 28, GOLD)
        p.disc(0, 0, 24, NIGHT)
        p.star(0, 0, 21, CYAN)


def span(p, t):
    # Hairlines carry one bright point out of the inscription band onto a blank page.
    reach = sweep(t, 28.96, 30.05)
    if not reach:
        return
    full = sweep(t, 31.76, 35.78)
    for side in (1, -1):
        with p.at(angle=90 * (1 - side)):
            x = 324 + 321 * reach
            p.line((324, 0), (x, 0), CYAN, 3)
            p.line((368, 11), (x, 11), GOLD, 1.5)
            if full:
                with p.at(645, 0):
                    p.ring(222, BRASS, 2, 0, 360 * full)
                    p.ring(232, GOLD, 3, -84, 168 * full)
                    p.ticks(240, 180, 21, GOLD, 2, -56, 112 / 360 * full)
                    p.ring(269, BRASS, 1.4, -56, 112 * full)
                    gem(p, 268, 0, 23 * full)
                for sy in (-1, 1):
                    with p.at(0, 0):
                        p.c.scale(1, sy)
                        # Tangents from a common central mark and two countercurves.
                        a = full
                        for y, w in ((0, 3), (13, 1.5)):
                            p.line((0, 485 + y), (931 * a, 485 + y - 485 * a), GOLD, w)
                        p.line((358, 384), (358 + 572 * a, 384 - 384 * a), BRASS, 2)
                        p.line((216, 421), (216 + 599 * a, 421), BRASS, 1.4)
                        p.line((645, 0), (645, 425 * a), BRASS, 1.4)
                        p.line((456, 0), (456, 478 * a), BRASS, 1.5)
                        for i in range(4):
                            with p.at(645, 0):
                                p.ring(
                                    284 + 13 * i, BRASS if i % 2 else GOLD, 1.6 + i % 2, 24 + i * 9, 89 * a
                                )
                        for i in range(8):
                            k = frac(t, 32.6 + i * 0.31, 33.23 + i * 0.31)
                            p.lozenge(478 + 22 * i, 421, 5 * k, 5 * k, GOLD)
                        gem(p, 645, 336, 26 * a)
                        p.star(456, 421, 16 * a, CYAN)
                        p.star(645, 421, 18 * a, IVORY)
                        # Line-screen wedge on the far edge. Each stroke grows from the rail.
                        for j in range(31):
                            h = 102 * max(0, sin(j * pi / 30)) ** 1.6
                            p.rect(713 + j * 7, 421 - h * full * 0.5, 1.2, h * full * 0.5, GOLD)
            with p.at(x, 0):
                satellite(p, t, side)
                glow(p, 0, 0, 85, CYAN, 0.48 * (1 - full))
                p.star(0, 0, 39 * (1 - full) * reach, CYAN)


def tableau(p, t):
    approach = sweep(t, 27.48, 30.81)
    retreat = sweep(t, 31.42, 35.98)
    drift = sweep(t, 35.98, 38)
    zoom = 1 + 0.29 * ease(t, 26.62, 28.52) + 1.26 * approach - 1.55 * retreat - 0.045 * drift
    x = 645 * sweep(t, 28.2, 30.68) * (1 - retreat)
    angle = -14 * approach + 34 * ease(t, 30.18, 33.39) - 20 * retreat
    with p.at(angle=angle, zoom=zoom):
        p.c.translate(-x, 0)
        span(p, t)
        if t > 26.55:
            p.disc(0, 0, 357 * ease(t, 27.04, 29.49), NIGHT)
        heart(p, t)
        aperture(p, t)
        accent = pulse(t, 35.8, 0.71)
        if accent:
            glow(p, 0, 0, 514, GOLD, 0.28 * accent)
            for j in range(8):
                with p.at(angle=j * 45):
                    p.star(447, 0, 46 * accent, IVORY)
            p.star(0, 0, 135 * accent, IVORY)


@lru_cache(maxsize=1)
def illumination(scale):
    layer = skia.Surface(round(1920 * scale), round(1080 * scale))
    c = layer.getCanvas()
    c.clear(skia.ColorTRANSPARENT)
    c.scale(scale, scale)
    glow(Pen(c, scale), 960, 540, 1110, TEAL, 0.21)
    return layer.makeImageSnapshot()


def crown(p, t):
    intensity = ease(t, 26, 28.89) * (1 - ease(t, 37.94, 39))
    if intensity:
        with p.at():
            p.c.resetMatrix()
            p.c.drawImage(illumination(p.factor), 0, 0, paint=skia.Paint(Alphaf=intensity))
    if t < 38:
        tableau(p, t)
        return
    # Draw opposing halves of the same plate. Its cut edges become the title frame.
    cut = sweep(t, 38, 39.02)
    for s in (1, -1):
        with p.at():
            offset = 675 * cut
            p.c.clipRect(
                skia.Rect.MakeLTRB(offset if s > 0 else -960, -540, 960 if s > 0 else -offset, 540)
            )
            with p.at(s * offset, 0, zoom=1 + 0.35 * cut):
                tableau(p, 38)
            if cut:
                p.c.scale(s, 1)
                p.rect(offset + 250, 0, 250, 540, alpha(NIGHT, 0.32 * cut))
                p.line((offset, -540), (offset, 540), GOLD, 5 * cut)
                p.line((offset + 12, -540), (offset + 12, 540), BRASS, 2 * cut)
    line = ease(t, 38.68, 39.74)
    if line:
        for j in range(2):
            with p.at(angle=j * 180):
                p.line((639, -540), (639, 540), BRASS, 1.5 * line)
                p.line((630, -540), (630, 540), BRASS, 1.3 * line)
                gem(p, 635, 0, 29 * line)
                for sy in (-1, 1):
                    p.line((635, sy * 345), (635 - 635 * line, sy * 345), BRASS, 1.3)
                    gem(p, 635, sy * 345, 14 * line)
                    p.star(0, sy * 345, 22 * line, IVORY)
                    for i in range(1, 4):
                        p.lozenge(i * 26, sy * 345, 6 * line, (11 - i * 2) * line, GOLD)
