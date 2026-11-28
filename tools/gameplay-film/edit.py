"""Camera, optical enlargements and transitions for the recorded game plates."""

from functools import lru_cache
from pathlib import Path
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def rgb(value):
    return tuple(bytes.fromhex(value)[::-1])


INK = rgb("232721")
PARCHMENT = rgb("f3ead5")
BRASS = rgb("e9ac4b")
COPPER = rgb("a74328")
BLUE = rgb("152c41")
ICE = rgb("dbe9ed")
MINT = rgb("82dbd1")


def ease(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def ramp(t, a, b):
    return ease((t - a) / (b - a))


def lerp(a, b, k):
    return a + (b - a) * k


def mid(box):
    x, y, w, h = box
    return (x + w / 2, y + h / 2)


@lru_cache(maxsize=64)
def lettering(words, px, spacing):
    font = ImageFont.truetype(str(Path(__file__).with_name("assets") / "FilmSerif.ttf"), px)
    width = round(sum(font.getlength(c) for c in words)) + (len(words) - 1) * spacing + 6
    mask = Image.new("L", (width, round(px * 1.25)))
    d = ImageDraw.Draw(mask)
    x = 0
    for c in words:
        d.text((x, 0), c, font=font, fill=255, anchor="lt")
        x += font.getlength(c) + spacing
    return np.asarray(mask)


class Edit:
    def __init__(self, width):
        self.w = width
        self.scale = width / 1920
        self.h = round(1080 * self.scale)
        self.paper = np.empty((self.h, self.w, 3), np.uint8)

    def pt(self, p):
        return tuple(round(z * self.scale) for z in p)

    def line(self, p, q, color, weight=2):
        cv2.line(self.paper, self.pt(p), self.pt(q), color, max(1, round(weight * self.scale)), cv2.LINE_AA)

    def panel(self, rect, color):
        x, y, w, h = rect
        self.paper[
            round(y * self.scale) : round((y + h) * self.scale),
            round(x * self.scale) : round((x + w) * self.scale),
        ] = color

    def words(self, x, y, text, size, col, gap=2, enter=1):
        if enter <= 0:
            return
        mask = lettering(text, max(9, round(size * self.scale)), round(gap * self.scale))
        x, y = self.pt((x, y + 16 * (1 - enter)))
        height = min(mask.shape[0], self.h - y)
        width = min(mask.shape[1], self.w - x)
        if height <= 0 or width <= 0:
            return
        alpha = mask[:height, :width, None].astype("float32") * (enter / 255)
        dest = self.paper[y : y + height, x : x + width]
        dest[:] = dest * (1 - alpha) + np.array(col) * alpha

    def view(self, src, rect, cx, cy, width):
        """Project native CSS-space into an output aperture; return that same transform."""
        x, y, w, h = rect
        density = src.shape[1] / 1536
        left, top = self.pt((x, y))
        right, bottom = self.pt((x + w, y + h))
        scale = w / width
        sx, sy = cx - w / (2 * scale), cy - h / (2 * scale)
        k = density / (self.scale * scale)
        matrix = np.array([[k, 0, sx * density], [0, k, sy * density]], np.float32)
        cv2.warpAffine(
            src,
            matrix,
            (right - left, bottom - top),
            self.paper[top:bottom, left:right],
            cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
            borderMode=cv2.BORDER_REPLICATE,
        )
        return lambda p: (x + (p[0] - sx) * scale, y + (p[1] - sy) * scale)

    def detail(self, src, box, rect):
        return self.view(src, rect, *mid(box), box[2])

    def ring(self, xy, r, color, width=2):
        cv2.circle(
            self.paper,
            self.pt(xy),
            max(1, round(r * self.scale)),
            color,
            max(1, round(width * self.scale)),
            cv2.LINE_AA,
        )

    def pointer(self, m, t, project, rect, fade=1):
        if fade < 0.18:
            return
        x, y, held = m["pointer"][min(len(m["pointer"]) - 1, round(t * m["fps"]))]
        pos = project((x, y))
        px, py = pos
        rx, ry, rw, rh = rect
        if not (rx + 18 < px < rx + rw - 18 and ry + 18 < py < ry + rh - 18):
            return
        self.ring(pos, 9 if held else 12, INK, 5)
        self.ring(pos, 9 if held else 12, PARCHMENT, 2)
        cv2.circle(self.paper, self.pt(pos), max(1, round(2.8 * self.scale)), BRASS, -1, cv2.LINE_AA)
        for ev in m["events"]:
            age = t - ev["frame"] / m["fps"]
            if ev["action"] == "up" and 0 <= age < 0.28:
                ex, ey = project(ev["pos"])
                if rx + 35 < ex < rx + rw - 35 and ry + 35 < ey < ry + rh - 35:
                    self.ring((ex, ey), 13 + age * 75, COPPER if m["name"] != "symmetry" else MINT, 2)

    def rail(self, x, y, w, color, accent, progress):
        self.line((x, y), (x + w, y), color, 1.5)
        self.line((x, y), (x + w * progress, y), accent, 3)
        p = x + w * progress
        self.line((p - 4, y + 5), (p + 4, y - 5), accent, 2)

    def flow(self, points, k, project, col):
        if not 0 < k < 1:
            return
        stop = k * (len(points) - 1)
        start = max(0, stop - 5)
        pos = np.arange(start, stop, 0.65).tolist() + [stop]

        def at(u):
            i = int(u)
            v = u - i
            return project((1 - v) * points[i] + v * points[min(i + 1, len(points) - 1)])

        pts = np.asarray([self.pt(at(u)) for u in pos], np.int32)
        if len(pts) > 1:
            cv2.polylines(self.paper, [pts], False, col, max(1, round(3 * self.scale)), cv2.LINE_AA)
        cv2.circle(self.paper, tuple(pts[-1]), max(1, round(4 * self.scale)), col, -1, cv2.LINE_AA)

    def draw(self, f, m, t):
        a = m["anchors"]
        ox, oy = a["origin"]
        self.paper[:] = INK
        rect = (530, 0, 1390, 1080)
        opening = ramp(t, 0, 1.6)
        scene = self.view(
            f,
            rect,
            ox + lerp(14, 0, opening),
            oy - lerp(78, 10, opening),
            lerp(610, 838, opening) - 30 * ramp(t, 3.4, 5.5),
        )
        self.line((530, 0), (530, 1080), BRASS, 4)
        self.rail(65, 316, 375, rgb("5c5b4d"), BRASS, min(1, t / 3.45))
        self.words(61, 374, "三角与圆", 89, PARCHMENT, 3)
        self.words(61, 501, "绘成炎阵", 89, BRASS, 3, ramp(t, 0.20, 0.52))
        # Enlarge the actual button during the save.
        if t >= 3.85:
            k = ramp(t, 3.85, 4.12)
            b = a["save"]
            target = (64, 696, round(247 * k), 65)
            if target[2] > 2:
                r = (b[0], b[1], b[2] * k, b[3])
                click = self.detail(f, r, target)
                if t < 4.9:
                    self.pointer(m, t, click, target)
        self.pointer(m, t, scene, rect, 1 - ramp(t, 3.8, 4.05))

    def head(self, text, progress, night=False):
        base, accent, fg = (BLUE, MINT, ICE) if night else (INK, BRASS, PARCHMENT)
        self.panel((0, 0, 1920, 173), base)
        self.panel((0, 165, 1920, 8), accent)
        self.words(95, 44, text, 72, fg, 5)
        self.rail(1101, 87, 700, rgb("425563") if night else rgb("59594a"), accent, progress)

    def place(self, f, m, t):
        a = m["anchors"]
        lib = a["lib"]
        gx, gy = mid(a["generator"])
        k = ramp(t, 0.15, 2.22)
        cx = lerp(lib[0] + lib[2] * 1.13, gx + 25, k)
        cy = lerp(mid(lib)[1], gy, k)
        rect = (0, 173, 1920, 907)
        scene = self.view(f, rect, cx, cy, lerp(575, 773, k))
        self.head("把阵图拖入蓝图", t / 3)
        px, py, pressed = m["pointer"][min(round(t * m["fps"]), len(m["pointer"]) - 1)]
        if pressed:
            xy = scene((px, py))
            # Chromium omits the OS drag image from a surface capture. Lift the
            # real thumbnail from this same frame until the native drop occurs.
            x, y = round(xy[0] + 24), round(xy[1] - 76)
            if 0 < x < 1770 and 180 < y < 940:
                self.detail(f, (lib[0] + 4, lib[1] + 9, 62, 62), (x, y, 110, 110))
                self.line((x, y + 110), (x + 110, y + 110), COPPER, 3)
        self.pointer(m, t, scene, rect)

    def counter(self, f, box, k):
        if k <= 0:
            return
        x, y, w, h = box
        # Keep the complete live balance and per-second rate together.
        dest = (1270, 13, round(610 * k), 138)
        if dest[2] > 2:
            self.detail(f, (x, y, w * k, h), dest)

    def wire(self, f, m, t):
        a = m["anchors"]
        left = a["gen"]
        right = a["sink"]
        reach = (left[0] + right[0] + right[2]) / 2
        y = (mid(left)[1] + mid(right)[1]) / 2
        zoom = ramp(t, 1.35, 2.6)
        rect = (0, 173, 1920, 907)
        scene = self.view(f, rect, lerp(reach + 10, reach + 12, zoom), y - 3, lerp(640, 622, zoom))
        locked = next(ev["frame"] / m["fps"] for ev in m["events"] if ev["action"] == "up")
        self.head("接通凝华器" if t < locked + 0.16 else "炎流化为魔力", min(1, t / (locked + 0.08)))
        if t > locked + 0.16:
            self.counter(f, a["mana"], ramp(t, locked + 0.16, locked + 0.42))
        for n in range(4):
            self.flow(np.asarray(a["edges"][0]), (t - locked - 0.07 - n * 1.04) / 0.69, scene, COPPER)
        self.pointer(m, t, scene, rect, 1 - ramp(t, 2.2, 2.7))

    def upgrade(self, f, m, t):
        a = m["anchors"]
        rect = (0, 173, 890, 907)
        sx, sy = mid(a["sink"])
        self.view(f, rect, sx - 13, sy - 3, 342 - 26 * ramp(t, 1.35, 2.75))
        self.paper[round(173 * self.scale) :, round(890 * self.scale) :] = PARCHMENT
        x, y, w, h = a["row"]
        crop = (x - 2, 106, w + 11, y + h - 100)
        proof = (949, 325, 915, round(915 * crop[3] / crop[2]))
        detail = self.detail(f, crop, proof)
        self.line((890, 173), (890, 1080), COPPER, 4)
        self.head("用魔力精炼墨质", min(1, t / 1.45))
        self.counter(f, a["mana"], 1)
        self.pointer(m, t, detail, proof)

    def symmetry(self, f, m, t):
        a = m["anchors"]
        ox, oy = a["origin"]
        rect = (0, 0, 1390, 1080)
        k = ramp(t, 0.55, 2.9)
        self.paper[:] = BLUE
        scene = self.view(
            f, rect, ox, lerp(oy - 97, oy - 11, k), lerp(553, 789, k) - 16 * ramp(t, 5.7, 7.8)
        )
        self.line((1390, 0), (1390, 1080), MINT, 4)
        self.rail(1454, 305, 387, rgb("416071"), MINT, min(1, t / 4.4))
        self.words(1450, 370, "一笔", 111, ICE, 7)
        self.words(1450, 517, "六组阵纹", 82, MINT, 3)
        tool = a["tool"]
        self.detail(f, (tool[0] - 2, tool[1] - 2, tool[2] + 4, tool[3] + 4), (1457, 694, 126, 126))
        self.words(1606, 740, "对称画笔", 39, ICE, 1)
        if 1.7 < t < 2.20 or 4.15 < t < 4.65:
            mark = 1.7 if t < 2.20 else 4.15
            k = ramp(t, mark, mark + 0.5)
            for i in range(6):
                angle = i * math.tau / 6 - math.pi / 2
                r = 151 + 11 * k
                ca, sa = math.cos(angle), math.sin(angle)
                self.line(
                    scene((ox + ca * r, oy + sa * r)),
                    scene((ox + ca * (r + 11 * (1 - k)), oy + sa * (r + 11 * (1 - k)))),
                    MINT,
                    2,
                )
        self.pointer(m, t, scene, rect, 1 - ramp(t, 4.7, 5.1))

    def network(self, f, m, t):
        a = m["anchors"]
        hull = a["hull"]
        left = min(b[0] for b in hull)
        right = max(b[0] + b[2] for b in hull)
        top = min(b[1] for b in hull)
        bottom = max(b[1] + b[3] for b in hull)
        x, y = mid(a["first"])
        k = ramp(t, 0.18, 1.82)
        rect = (0, 173, 1920, 907)
        width = max(right - left + 85, (bottom - top + 36) * 1920 / 907)
        scene = self.view(
            f,
            rect,
            lerp(x + 72, (right + left) / 2, k),
            lerp(y, (top + bottom) / 2, k),
            lerp(496, width, k),
        )
        self.head("三座法阵汇流", min(1, t / 3.7), True)
        for i, points in enumerate(a["edges"]):
            start = [1.40, 1.57, 1.74, 2.63, 3.32][i]
            for cycle in (0, 2.5):
                self.flow(
                    np.asarray(points),
                    (t - start - cycle) / (0.96 if i < 3 else 0.65),
                    scene,
                    [rgb("b34b2d"), rgb("247657"), rgb("aa7327"), rgb("267f84"), rgb("24818a")][i],
                )
        return scene(mid(a["thumb"])), a["thumb"][2] * 960 / lerp(496, width, k)

    def dock(self, previous, t, target, radius):
        # The previous lens contains the very drawing saved on this live card.
        src = np.array([695.0, 560.0])
        k = ramp(t, 0, 0.74)
        dest = src + (np.array(target) - src) * k
        z = lerp(1, radius / 425, k)
        aperture = lerp(1950, 454, ramp(t, 0, 0.22)) * z
        M = np.array(
            [[z, 0, (dest[0] - z * src[0]) * self.scale], [0, z, (dest[1] - z * src[1]) * self.scale]],
            np.float32,
        )
        moving = cv2.warpAffine(previous, M, (self.w, self.h), flags=cv2.INTER_LINEAR)
        mask = np.zeros((self.h, self.w), np.uint8)
        cv2.circle(mask, self.pt(dest), max(1, round(aperture * self.scale)), 255, -1, cv2.LINE_AA)
        opacity = 1 - ramp(t, 0.49, 0.74)
        patch = moving if opacity == 1 else cv2.addWeighted(moving, opacity, self.paper, 1 - opacity, 0)
        cv2.copyTo(patch, mask, self.paper)
        if 0.17 < t < 0.55:
            self.ring(dest, aperture, MINT, 2)

    def title(self, f, m, t):
        k = ramp(t, 0, 1.85)
        rect = (0, 0, 1920, 1080)
        self.view(f, rect, 810, 435, lerp(1210, 1250, k))
        bg = tuple(int(v) for v in f[620, 22])
        self.panel((0, 0, 735, 1080), bg)
        # Isolate the real title and maker's mark from the menu.
        a = m["anchors"]
        title = a["title"]
        brand = a["brand"]
        crop = (title[0] - 10, brand[1] - 5, 385, title[1] + title[3] - brand[1] + 8)
        w = 653
        h = round(w * crop[3] / crop[2])
        self.detail(f, crop, (71, round(537 - h / 2), w, h))

    def compose(self, name, frame, meta, t, previous):
        meta["name"] = name
        anchor = getattr(self, name)(frame, meta, t)
        if name == "network" and previous is not None and t < 0.74:
            self.dock(previous, t, *anchor)
        elif previous is not None and t < 0.20:
            k = ramp(t, 0, 0.20)
            if name in ("symmetry", "title"):
                center = self.pt((698 if name == "symmetry" else 1315, 510))
                radius = round(k * 1.13 * self.w)
                mask = np.zeros((self.h, self.w), np.uint8)
                cv2.circle(mask, center, radius, 255, -1, cv2.LINE_AA)
                np.copyto(self.paper, previous, where=(mask == 0)[:, :, None])
                if 0 < k < 1:
                    cv2.circle(
                        self.paper, center, radius, BRASS, max(1, round(3 * self.scale)), cv2.LINE_AA
                    )
            else:
                edge = round((-0.12 + 1.24 * k) * self.w)
                skew = round(0.095 * self.w)
                polygon = np.array(
                    [(edge + skew, 0), (self.w, 0), (self.w, self.h), (edge - skew, self.h)], np.int32
                )
                mask = np.zeros((self.h, self.w), np.uint8)
                cv2.fillPoly(mask, [polygon], 255)
                np.copyto(self.paper, previous, where=(mask > 0)[:, :, None])
                cv2.line(
                    self.paper,
                    (edge + skew, 0),
                    (edge - skew, self.h),
                    BRASS,
                    max(1, round(4 * self.scale)),
                    cv2.LINE_AA,
                )
        return self.paper
