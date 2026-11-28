"""Picture edit. All artwork, lettering and interface details come from camera plates."""

import math

import cv2
import numpy as np


def clamp(x):
    return max(0.0, min(1.0, x))


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def ramp(t, start, end):
    return smooth((t - start) / (end - start))


def mix(a, b, f):
    return a + (b - a) * f


def midpoint(rect):
    return np.array([rect[0] + rect[2] / 2, rect[1] + rect[3] / 2])


def bgr(h):
    return tuple(bytes.fromhex(h)[::-1])


GOLD, ICE, EMBER = map(bgr, ("e9c476", "9cd8d4", "ef9474"))
FULL = (0, 0, 1920, 1080)


class Edit:
    def __init__(self, width):
        self.k = width / 1920
        self.width, self.h = width, round(width * 9 / 16)
        self.canvas = np.empty((self.h, width, 3), np.uint8)
        # Open up the native dark ink and middle tones. Paper white stays neutral.
        self.lut = np.interp(
            np.arange(256),
            [0, 9, 17, 32, 60, 101, 155, 210, 255],
            [0, 8, 19, 41, 79, 130, 181, 226, 255],
        ).astype(np.uint8)
        self.title_mask = None
        self.medallion = None
        sy, sx = np.mgrid[: max(1, self.h // 4), : max(1, width // 4)]
        self.grid_x = sx.astype(np.float32) * (1920 / sx.shape[1])
        self.grid_y = sy.astype(np.float32) * (1080 / sy.shape[0])

    def p(self, xy):
        return tuple(np.rint(np.asarray(xy) * self.k).astype(int))

    def view(self, src, anchor, span, pin=(960, 540), rect=FULL, roll=0):
        """Register a native CSS point to an output point, including within split apertures."""
        xx, yy, w, h = rect
        x, y = self.p((xx, yy))
        right, bottom = self.p((xx + w, yy + h))
        density = src.shape[1] / 1536
        zoom = 1920 / span
        reduction = density / (zoom * self.k)
        divisor = 4 if reduction >= 3.8 else 2 if reduction >= 1.65 else 1
        if divisor > 1:
            src = cv2.resize(src, None, fx=1 / divisor, fy=1 / divisor, interpolation=cv2.INTER_AREA)
            density /= divisor
        c, s = math.cos(math.radians(roll)), math.sin(math.radians(roll))
        orient = np.array([[c, -s], [s, c]], float)
        inv = orient.T * (density / (zoom * self.k))
        anchor, pin = np.asarray(anchor), np.asarray(pin)
        origin = anchor * density + inv @ (np.array([x, y]) - pin * self.k)
        mat = np.column_stack((inv, origin)).astype(np.float32)
        cv2.warpAffine(
            src,
            mat,
            (right - x, bottom - y),
            self.canvas[y:bottom, x:right],
            flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
            borderMode=cv2.BORDER_REPLICATE,
        )
        return lambda xy: pin + zoom * (orient @ (np.asarray(xy) - anchor))

    def line(self, a, b, color, thick=2):
        cv2.line(self.canvas, self.p(a), self.p(b), color, max(1, round(thick * self.k)), cv2.LINE_AA)

    def arc(self, xy, radius, a, sweep, color, thick=2):
        r = max(1, round(radius * self.k))
        cv2.ellipse(
            self.canvas,
            self.p(xy),
            (r, r),
            0,
            a,
            a + sweep,
            color,
            max(1, round(thick * self.k)),
            cv2.LINE_AA,
        )

    def flare(self, xy, age, color, size=1):
        if not 0 <= age < 0.30:
            return
        k = age / 0.30
        r = (9 + 27 * smooth(k)) * size
        col = tuple(round(v * (1 - k) ** 0.75) for v in color)
        for angle in (-80, 100):
            self.arc(xy, r, angle + 27 * k, 110 * (1 - k) + 14, col, 2)
        inside = (1 - k) ** 2 * size
        if inside > 0.05:
            x, y = xy
            for dx, dy in [(14 * inside, 0), (0, 8 * inside)]:
                self.line((x - dx, y - dy), (x + dx, y + dy), col, 2)

    def radial_flare(self, proj, origin, offset, age, color, size):
        if not 0 <= age < 0.30:
            return
        count = 1 if np.linalg.norm(offset) < 2 else 6
        for i in range(count):
            c, s = math.cos(i * math.pi / 3), math.sin(i * math.pi / 3)
            d = [c * offset[0] - s * offset[1], s * offset[0] + c * offset[1]]
            self.flare(proj(origin + d), age, color, size)

    def pointer(self, meta, t, proj, color=GOLD, trail=True):
        idx = min(round(t * meta["fps"]), len(meta["pointer"]) - 1)
        x, y, down = meta["pointer"][idx]
        at = proj((x, y))
        if trail and down:
            tail = [self.p(proj(p[:2])) for p in meta["pointer"][max(0, idx - 5) : idx + 1]]
            cv2.polylines(
                self.canvas,
                [np.array(tail, np.int32)],
                False,
                color,
                max(1, round(2 * self.k)),
                cv2.LINE_AA,
            )
        self.arc(at, 7 if down else 10, 0, 360, bgr("101522"), 4)
        self.arc(at, 7 if down else 10, 0, 360, color, 2)
        cv2.circle(self.canvas, self.p(at), max(1, round(2 * self.k)), color, -1, cv2.LINE_AA)
        for ev in meta["events"]:
            if ev["action"] == "up":
                self.flare(proj(ev["pos"]), t - ev["frame"] / meta["fps"], color)

    def surge(self, route, proj, travel, color):
        if not 0 < travel < 1:
            return
        pts = np.asarray(route)
        head = travel * (len(pts) - 1)
        for width, length, factor in [(2, 10, 0.54), (3.4, 4, 1)]:
            trail = np.arange(max(0, head - length), head, 0.65).tolist() + [head]
            xy = np.column_stack([np.interp(trail, np.arange(len(pts)), pts[:, i]) for i in range(2)])
            path = np.array([self.p(proj(p)) for p in xy], np.int32)
            cv2.polylines(
                self.canvas,
                [path],
                False,
                tuple(round(c * factor) for c in color),
                max(1, round(width * self.k)),
                cv2.LINE_AA,
            )
        cv2.circle(self.canvas, tuple(path[-1]), max(1, round(3.4 * self.k)), color, -1, cv2.LINE_AA)

    def tile(self, src, box, rect):
        x, y, w, h = rect
        center = (x + w / 2, y + h / 2)
        return self.view(src, midpoint(box), box[2] * 1920 / w, center, rect)

    def blade(self, previous, phase):
        if previous is None or not 0 < phase < 1:
            return
        x = -190 + 2310 * smooth(phase)
        mask = np.zeros(self.canvas.shape[:2], np.uint8)
        polygon = np.array(
            [self.p(q) for q in [(x + 145, 0), (1920, 0), (1920, 1080), (x - 145, 1080)]], np.int32
        )
        cv2.fillConvexPoly(mask, polygon, 255)
        cv2.copyTo(previous, mask, self.canvas)
        self.line((x + 145, 0), (x - 145, 1080), GOLD, 2)

    def expose_ink(self, center, phase, radius):
        if not 0 <= phase < 1:
            return
        # A moving exposure of actual bright strokes, with a very short optical halo.
        small = cv2.resize(
            self.canvas, (self.grid_x.shape[1], self.grid_x.shape[0]), interpolation=cv2.INTER_AREA
        )
        diff = np.maximum(0, small.astype(np.float32) - np.array([29, 27, 24], np.float32))
        r = np.hypot(self.grid_x - center[0], self.grid_y - center[1])
        band = np.exp(-(((r - phase * radius) / max(35, 0.115 * radius)) ** 2))
        band *= min(1, (1 - phase) * 7)
        light = np.clip(diff * (1.75 * band[:, :, None]), 0, 126).astype(np.uint8)
        glow = cv2.resize(cv2.GaussianBlur(light, (0, 0), 1.4), (self.width, self.h))
        cv2.add(self.canvas, glow, self.canvas)

    def gallery(self, frames, records, u):
        # First all four quadrants share one center. The four optical axes then
        # slide apart until every complete game viewport fits its own quadrant.
        spread = ramp(u, 0.11, 0.32) * (1 - ramp(u, 0.72, 0.89))
        tint = ramp(u, 0, 0.09) * (1 - ramp(u, 0.91, 1))
        base = None
        if tint < 1:
            a = records[0]["anchors"]
            self.view(frames[0], a["origin"], 1225, (960, 549))
            base = self.canvas.copy()
        for i, (f, m) in enumerate(zip(frames, records)):
            col, row = i % 2, i // 2
            a = m["anchors"]
            o = np.asarray(a["origin"])
            radius = np.linalg.norm(o - a["rim"])
            desired = mix(302 * 1920 / 1225, 197, spread)
            pin = (mix(960, 960 * col + 414, spread), mix(549, 540 * row + 284, spread))
            rect = (col * 960, row * 540, 960, 540)
            self.view(f, o, 1920 * radius / desired, pin, rect)
        if spread > 0.08:
            color = tuple(round(v * spread) for v in (93, 104, 118))
            self.line((960, 0), (960, 1080), color, 2)
            self.line((0, 540), (1920, 540), color, 2)
        if base is not None:
            cv2.addWeighted(self.canvas, tint, base, 1 - tint, 0, self.canvas)

    def lockup(self, frames, records, u):
        if self.title_mask is None:
            # Use the four glyphs actually displayed by the game's Chinese H1.
            src = frames[0]
            scale = src.shape[1] / 1536
            x, y, w, h = records[0]["anchors"]["title"]
            crop = src[
                round(y * scale) : round((y + h) * scale), round(x * scale) : round((x + w) * scale)
            ]
            grey = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
            ink = np.clip((grey.astype(float) - 36) * 255 / 185, 0, 255).astype(np.uint8)
            x, y, w, h = cv2.boundingRect((ink > 25).astype(np.uint8))
            self.title_mask = ink[y : y + h, x : x + w]
            a = records[1]["anchors"]
            rad = abs(a["rim"][1] - a["origin"][1]) * 0.266
            cx, cy = np.array(a["origin"]) * scale
            r = rad * scale
            self.medallion = frames[1][
                round(cy - r) : round(cy + r), round(cx - r) : round(cx + r)
            ].copy()
        self.canvas[:] = bgr("0c101b")
        opening = ramp(u, 0, 0.30)
        rad = round(mix(317, 148, opening) * self.k)
        center = self.p((960, mix(540, 389, opening)))
        emblem = cv2.resize(self.medallion, (2 * rad, 2 * rad), interpolation=cv2.INTER_AREA)
        sy, sx = center[1] - rad, center[0] - rad
        mask = np.zeros(emblem.shape[:2], np.uint8)
        cv2.circle(mask, (rad, rad), rad - 1, 255, -1, cv2.LINE_AA)
        cv2.copyTo(emblem, mask, self.canvas[sy : sy + 2 * rad, sx : sx + 2 * rad])
        self.arc((960, mix(540, 389, opening)), rad / self.k + 6, -90, 360, bgr("a88d58"), 1.4)
        reveal = ramp(u, 0.08, 0.32)
        if reveal:
            h, w = self.title_mask.shape
            dw = round(598 * self.k)
            dh = round(dw * h / w)
            alpha = cv2.resize(self.title_mask, (dw, dh), interpolation=cv2.INTER_AREA)
            xx, yy = self.p((960, 665))
            yy -= dh // 2
            xx -= dw // 2
            # The ink spreads sideways from the center along its own character strokes.
            spread = np.clip(
                1.15 * reveal * dw / 2 - np.abs(np.arange(dw) - (dw - 1) / 2), 0, max(1, 18 * self.k)
            ) / (18 * self.k)
            opacity = (alpha * (spread.clip(0, 1) / 255)[None, :])[..., None]
            dest = self.canvas[yy : yy + dh, xx : xx + dw]
            dest[:] = dest * (1 - opacity) + np.array(bgr("f0e2c9")) * opacity

    def compose(self, shot, frames, records, u, t, previous):
        n = shot.name
        m = records[0]
        f = frames[0]
        a = m["anchors"]
        at = u * shot.frames / 60
        if n == "quartet":
            self.gallery(frames, records, u)
        elif n == "title":
            self.lockup(frames, records, u)
        elif n in ("nib", "compass", "reflect", "linkage", "hex", "hub", "petals", "eyes", "enamel"):
            # Camera keys are in native workbench coordinates around the same drawn center.
            # The compass framing includes the live construction bar. The petal pullback
            # leaves the actual sixfold control in frame before following the stylus.
            views = {
                "nib": ((0, -11, 575), (0, -33, 858)),
                "compass": ((0, -46, 1040), (0, -46, 1040)),
                "reflect": ((0, -46, 1040), (-57, -38, 1080)),
                "linkage": ((-57, -38, 1080), (0, -20, 1000)),
                "hex": ((0, -20, 1000), (0, -13, 1134)),
                "hub": ((0, -13, 1134), (0, -13, 1134)),
                "petals": ((68, -53, 1350), (0, -15, 1175)),
                "eyes": ((0, -15, 1175), (0, -93, 951)),
                "enamel": ((30, -33, 1090), (0, -6, 1225)),
            }
            start, end = (np.asarray(k) for k in views[n])
            drift = ramp(u, 0.23, 0.92) if n == "petals" else smooth(u)
            dx, dy, span = mix(start, end, drift)
            o = np.asarray(a["origin"])
            proj = self.view(f, o + [dx, dy], span)
            self.pointer(m, t, proj, ICE if n in ("petals", "enamel") else GOLD)
            # A brief exposure runs along the native strokes only as construction commits.
            reactions = {
                "nib": ("triangle",),
                "compass": ("outer", "inner"),
                "reflect": ("mirror",),
                "linkage": ("stretched",),
                "hex": ("hex",),
                "hub": ("bezel", "collar"),
                "petals": ("petals",),
                "eyes": ("eyes",),
                "enamel": ("ring", "spine"),
            }
            for cue in reactions[n]:
                age = t - m["cues"][cue] / m["fps"]
                self.expose_ink(proj(o), age / 0.39, 635)
                if cue in ("petals", "eyes"):
                    d = np.asarray(a["base" if cue == "petals" else "eye"]) - o
                    self.radial_flare(proj, o, d, age, ICE, 0.9)
        elif n in ("wash", "wash-more"):
            o = np.asarray(a["origin"])
            v = smooth(u)
            if n == "wash":
                anchor = o + [mix(0, 12, v), mix(-80, -9, v)]
                span = mix(949, 1200, v)
            else:
                anchor = o + [mix(12, 30, v), mix(-9, -33, v)]
                span = mix(1200, 1090, v)
            proj = self.view(f, anchor, span)
            colors = {"fire": EMBER, "water": bgr("93bfea"), "wind": ICE, "earth": GOLD}
            for i, (target, ink) in enumerate(zip(a["targets"], a["colors"])):
                frame = m["cues"]["face" + str(i)]
                release = next(e for e in m["events"] if e["action"] == "up" and e["frame"] >= frame)
                age = t - release["frame"] / m["fps"]
                if abs(age) < 0.19:
                    self.pointer(m, t, proj, colors[ink], False)
                if 0 <= age < 0.30:
                    self.radial_flare(proj, o, np.asarray(target) - o, age, colors[ink], 0.85)
        elif n == "circuit":
            thumb = midpoint(a["thumb"])
            nodes = [a["gen"], a["sink"]]
            left = min(r[0] for r in nodes)
            right = max(r[0] + r[2] for r in nodes)
            top = min(r[1] for r in nodes)
            bottom = max(r[1] + r[3] for r in nodes)
            end = np.array([(left + right) / 2, (top + bottom) / 2])
            pull = ramp(u, 0, 0.42)
            start_span = max(235, 2.5 * a["thumb"][2])
            proj = self.view(f, mix(thumb, end, pull), mix(start_span, (right - left) * 1.27, pull))
            # Carry the actual high-resolution workbench drawing into its own live thumbnail.
            if u < 0.30:
                board = self.canvas.copy()
                o, rim = (np.asarray(records[1]["anchors"][k]) for k in ("origin", "rim"))
                target = proj(thumb)
                board_radius = abs(proj(thumb + [a["thumb"][2] * 0.44, 0])[0] - target[0])
                r = mix(473, board_radius, ramp(u, 0, 0.24))
                self.view(frames[1], o, 1920 * np.linalg.norm(o - rim) / r, target)
                if u > 0:
                    mask = np.zeros(self.canvas.shape[:2], np.uint8)
                    cv2.circle(
                        mask, self.p(target), max(1, round((r + 4) * self.k)), 255, -1, cv2.LINE_AA
                    )
                    inside = self.canvas.copy()
                    cv2.addWeighted(
                        self.canvas, 1 - ramp(u, 0, 0.13), board, ramp(u, 0, 0.13), 0, self.canvas
                    )
                    cv2.addWeighted(
                        inside, 1 - ramp(u, 0.14, 0.30), board, ramp(u, 0.14, 0.30), 0, inside
                    )
                    cv2.copyTo(inside, mask, self.canvas)
            if u > 0.20:
                self.pointer(m, t, proj, EMBER)
            plugged = t - m["cues"]["connect"] / m["fps"]
            self.surge(a["edges"][0], proj, plugged / 0.46, EMBER)
            self.flare(proj(a["input"]), plugged, GOLD, 1.4)
        elif n == "ley":
            o = np.asarray(a["origin"])
            v = smooth(u)
            proj = self.view(f, o + [mix(-30, 0, v), mix(38, 0, v)], mix(817, 1210, v))
            self.pointer(m, t, proj, ICE)
            for pos in a["pins"][:3]:
                self.flare(proj(pos), t - 2.9, GOLD)
        elif n == "stars":
            pts = np.array(a["points"])
            focus = pts.mean(axis=0)
            proj = self.view(f, focus + [12, mix(20, -5, u)], mix(735, 925, smooth(u)))
            self.pointer(m, t, proj, GOLD, False)
            for ev in m["events"]:
                if ev["action"] == "up":
                    self.flare(proj(ev["pos"]), t - ev["frame"] / m["fps"], GOLD, 1.8)
        elif n in ("socket", "stamp", "orrery"):
            o = np.array(a["origin"])
            v = smooth(u)
            if n == "socket":
                proj = self.view(f, o + [0, mix(0, -126, v)], mix(326, 588, v), (960, mix(549, 540, v)))
                self.pointer(m, t, proj)
            elif n == "stamp":
                proj = self.view(f, o + [0, mix(-126, 0, v)], mix(588, 1050, v))
                self.pointer(m, t, proj)
                for i in range(6):
                    q = math.pi / 2 + i * math.pi / 3
                    self.flare(proj(o + [181 * math.cos(q), -181 * math.sin(q)]), t - 1.23, GOLD, 1.8)
            else:
                close = ramp(u, 0.65, 0.99)
                span = mix(mix(1050, 1200, ramp(u, 0, 0.35)), 486, close)
                proj = self.view(f, o, span)
                for i in range(6):
                    q = math.pi / 2 + i * math.pi / 3
                    self.flare(
                        proj(o + [181 * math.cos(q), -181 * math.sin(q)]), at - 0.11 * i, ICE, 0.80
                    )
                self.expose_ink(proj(o), at / 0.84, 670)
                if close > 0:
                    radius = mix(1300, 317, close)
                    mask = np.zeros(self.canvas.shape[:2], np.uint8)
                    cv2.circle(mask, self.p(proj(o)), round(radius * self.k), 255, -1, cv2.LINE_AA)
                    self.canvas[mask == 0] = bgr("0c101b")
        else:
            raise KeyError(n)
        cv2.LUT(self.canvas, self.lut, self.canvas)
        if n == "title" and previous is not None and at < 0.12:
            v = ramp(at, 0, 0.12)
            cv2.addWeighted(self.canvas, v, previous, 1 - v, 0, self.canvas)
        if n in ("wash", "ley") and at < 0.125:
            if at == 0 and previous is not None:
                self.canvas[:] = previous
            else:
                self.blade(previous, at / 0.125)
        return self.canvas
