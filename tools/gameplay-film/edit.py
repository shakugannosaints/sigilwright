"""Picture edit. All artwork, lettering and interface details come from camera plates."""

import math

import cv2
import numpy as np

from optics import HUB, INK, PORT, STAR, Splices, paint_contours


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
    def __init__(self, width, artwork):
        self.k = width / 1920
        self.width, self.h = width, round(width * 9 / 16)
        self.canvas = np.empty((self.h, width, 3), np.uint8)
        # Open up the native dark ink and middle tones. Paper white stays neutral.
        self.lut = np.interp(
            np.arange(256),
            [0, 9, 17, 32, 60, 101, 155, 210, 255],
            [0, 8, 19, 41, 79, 130, 181, 226, 255],
        ).astype(np.uint8)
        self.splices = Splices(width, self.h)
        self.contours = paint_contours(artwork)
        # A modest chroma lift leaves the native neutral inks and four paper whites intact.
        luma = np.array([0.0722, 0.7152, 0.2126], np.float32)
        self.grade = 1.13 * np.eye(3, dtype=np.float32) - 0.13 * np.tile(luma, (3, 1))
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

    def glint(self, xy, strength, color=GOLD, reach=56, angle=-12):
        """A tapered specular reflection with a soft core, added to the underlying ink."""
        if strength <= 0:
            return
        ax = math.radians(angle)
        axis = np.array([math.cos(ax), math.sin(ax)])
        cross = np.array([-axis[1], axis[0]])
        center = np.asarray(self.p(xy))
        length = max(3.0, reach * self.k * (0.35 + 0.65 * strength))
        margin = math.ceil(length) + 5
        lo = np.maximum(center - margin, 0)
        hi = np.minimum(center + margin + 1, (self.width, self.h))
        if np.any(hi <= lo):
            return
        patch = self.canvas[lo[1] : hi[1], lo[0] : hi[0]]
        mask = np.zeros(patch.shape[:2], np.uint8)
        at = center - lo
        for direction, other, size, value in [(axis, cross, 1, 187), (cross, axis, 0.32, 141)]:
            arm = direction * length * size
            waist = other * max(1.0, 1.8 * self.k)
            points = np.int32(np.rint([at - arm, at + waist, at + arm, at - waist]))
            cv2.fillConvexPoly(mask, points, value, cv2.LINE_AA)
        cv2.circle(mask, tuple(at), max(1, round(2.8 * self.k)), 235, -1, cv2.LINE_AA)
        halo = cv2.GaussianBlur(mask, (0, 0), max(1.0, 3.8 * self.k))
        alpha = np.minimum(1, (mask.astype(np.float32) + 1.7 * halo) * strength / 255)
        cv2.add(patch, np.uint8(alpha[:, :, None] * color), dst=patch)

    def chase_contour(self, points, phase, color):
        # points are equidistant along one particular painted boundary, not its bounding box.
        if not 0 <= phase < 1:
            return
        count = len(points)
        head = int(phase * count)
        tail = max(0, head - round(0.30 * count))
        brightness = min(1, phase * 12 + 0.18, (1 - phase) * 8)
        for start, end, intensity in (
            (tail, (tail + head) // 2, 0.50),
            ((tail + head) // 2, head, 0.94),
        ):
            if end > start:
                segment = np.rint(points[start : end + 1] * self.k).astype(np.int32)
                ink = tuple(round(c * (0.40 + brightness * intensity * 0.60)) for c in color)
                cv2.polylines(
                    self.canvas, [segment], False, ink, max(1, round(1.85 * self.k)), cv2.LINE_AA
                )
        self.glint(points[head], brightness * 0.77, color, 15)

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

    def parallel_details(self, frame, meta, t, u):
        # The side cuts look at the very same native exposure as the main image:
        # one tracked vertex and another intersection of the linked construction.
        o = np.asarray(meta["anchors"]["origin"])
        idx = min(int(t * meta["fps"] + 1e-7), len(meta["pointer"]) - 1)
        vertex = np.asarray(meta["pointer"][idx][:2])
        v = vertex - o
        off = o + [-0.5 * v[0] + 0.8660254 * v[1], -0.8660254 * v[0] - 0.5 * v[1]]
        for right, focus in ((False, off), (True, vertex)):
            delay = 0.047 if right else 0
            spread = ramp(u, 0.055 + delay, 0.245 + delay) * (1 - ramp(u, 0.55 + delay, 0.79 + delay))
            if spread <= 0:
                continue
            x0 = 1434 if right else 0
            x1 = 1920 if right else 486
            low, high = self.p((x0, 0))[0], self.p((x1, 0))[0]
            strip = self.canvas[:, low:high]
            beneath = strip.copy()
            pin = (1724, 259) if right else (194, 642)
            self.view(frame, focus, 457 if right else 502, pin, (x0, 0, x1 - x0, 1080))
            edge = mix(-72, 399, spread)
            top, bottom = edge + 67, edge - 67
            if right:
                top, bottom = (x1 - x0) - bottom, (x1 - x0) - top
            side = (x1 - x0) if right else 0
            polygon = np.rint(
                np.array([(side, 0), (top, 0), (bottom, 1080), (side, 1080)]) * self.k
            ).astype(np.int32)
            mask = np.zeros(strip.shape[:2], np.uint8)
            cv2.fillConvexPoly(mask, polygon, 255, cv2.LINE_AA)
            alpha = mask.astype(np.float32) / 255
            cv2.blendLinear(beneath, strip, 1 - alpha, alpha, dst=strip)
            self.line((x0 + top, 0), (x0 + bottom, 1080), bgr("a69a76"), 1.6)
            if right and spread > 0.67:
                self.glint(pin, 0.56 * spread, ICE, 39, -14)

    def gallery(self, frames, records, u):
        exposure = min(clamp(u / 0.15), clamp((1 - u) / 0.13))
        if exposure < 1:
            self.view(frames[0], records[0]["anchors"]["origin"], 1225, (960, 549))
            base = self.canvas.copy()
        for i, (frame, record) in enumerate(zip(frames, records)):
            col, row = i % 2, i // 2
            delay = (0, 0.022, 0.014, 0.035)[i]
            spread = ramp(u, 0.115 + delay, 0.33 + delay) * (1 - ramp(u, 0.70 + delay, 0.87 + delay))
            a = record["anchors"]
            radius = np.linalg.norm(np.subtract(a["origin"], a["rim"]))
            desired = mix(302 * 1920 / 1225, 200, spread)
            pin = (mix(960, 960 * col + 418, spread), mix(549, 540 * row + 279, spread))
            self.view(frame, a["origin"], 1920 * radius / desired, pin, (col * 960, row * 540, 960, 540))
        rule = ramp(u, 0.14, 0.32) * (1 - ramp(u, 0.72, 0.88))
        if rule > 0:
            ink = tuple(round(v * rule) for v in (82, 96, 111))
            self.line((960, 0), (960, 1080), ink, 1.6)
            self.line((0, 540), (1920, 540), ink, 1.6)
        if exposure < 1:
            self.splices.reveal_skins(base, self.canvas, exposure)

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
            # Use the original full-size saved child for the seal, registered to its nested copy.
            rad = abs(a["rim"][1] - a["origin"][1])
            cx, cy = np.array(a["origin"]) * scale
            r = rad * scale
            self.medallion = frames[1][
                round(cy - r) : round(cy + r), round(cx - r) : round(cx + r)
            ].copy()
            nested = records[2]["anchors"]
            cx, cy = np.asarray(nested["origin"]) * scale
            r = abs(nested["origin"][1] - nested["rim"][1]) * 0.266 * scale
            self.nested_medallion = frames[2][
                round(cy - r) : round(cy + r), round(cx - r) : round(cx + r)
            ].copy()
        self.canvas[:] = bgr("0c101b")
        opening = ramp(u, 0, 0.30)
        rad = round(mix(317, 148, opening) * self.k)
        center = self.p((960, mix(540, 389, opening)))
        emblem = cv2.resize(self.medallion, (2 * rad, 2 * rad), interpolation=cv2.INTER_AREA)
        resolve = ramp(u, 0, 0.13)
        if resolve < 1:
            nested = cv2.resize(
                self.nested_medallion, (2 * rad, 2 * rad), interpolation=cv2.INTER_LINEAR
            )
            cv2.addWeighted(nested, 1 - resolve, emblem, resolve, 0, emblem)
        sy, sx = center[1] - rad, center[0] - rad
        mask = np.zeros(emblem.shape[:2], np.uint8)
        cv2.circle(mask, (rad, rad), rad - 1, 255, -1, cv2.LINE_AA)
        cv2.copyTo(emblem, mask, self.canvas[sy : sy + 2 * rad, sx : sx + 2 * rad])
        self.arc((960, mix(540, 389, opening)), rad / self.k + 6, -90, 360, bgr("a88d58"), 1.4)
        # Three tangent marks settle into the bezel before the title holds.
        settle = ramp(u, 0.03, 0.32)
        for i in range(3):
            angle = -90 + 120 * i - 31 * (1 - settle)
            self.arc((960, mix(540, 389, opening)), rad / self.k + 12, angle, 19, bgr("77654c"), 1.1)
        if u < 0.30:
            angle = math.radians(-72 + 179 * settle)
            xy = (
                960 + (rad / self.k + 6) * math.cos(angle),
                mix(540, 389, opening) + (rad / self.k + 6) * math.sin(angle),
            )
            self.glint(xy, math.sin(math.pi * u / 0.30) ** 1.5 * 0.82, GOLD, 93, -18)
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

    def compose(self, shot, frames, records, u, t):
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
            # Each pair of poses registers the same native center at both sides of a cut.
            views = {
                "nib": ((813, 572, 555), (910, 625, 1080)),
                "compass": ((910, 625, 1080), (977, 621, 1075)),
                "reflect": ((977, 621, 1075), (1030, 606, 1060)),
                "linkage": ((1030, 606, 1060), (916, 566, 1015)),
                "hex": ((916, 566, 1015), (945, 547, 1140)),
                "hub": ((945, 547, 1140), (845, 607, 1320)),
                "petals": ((845, 607, 1320), (965, 566, 1166)),
                "eyes": ((965, 566, 1166), (*INK, 930)),
                "enamel": ((914, 571, 1060), (960, 549, 1225)),
            }
            start, end = (np.asarray(k) for k in views[n])
            if n == "hub":
                drift = ramp(u, 0.36, 1)
            elif n == "petals":
                drift = ramp(u, 0.22, 0.93)
            else:
                drift = smooth(u)
            px, py, span = mix(start, end, drift)
            o = np.asarray(a["origin"])
            proj = self.view(f, o, span, (px, py))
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
                if n == "nib" and 0 <= age < 0.35:
                    # The actual released nib defines one vertex; rotate it to find the other two.
                    release = next(e for e in m["events"] if e["action"] == "up")
                    apex = np.asarray(release["pos"]) - o
                    verts = [
                        o
                        + [
                            apex[0] * math.cos(q) - apex[1] * math.sin(q),
                            apex[0] * math.sin(q) + apex[1] * math.cos(q),
                        ]
                        for q in (0, math.tau / 3, 2 * math.tau / 3)
                    ]
                    phase = age / 0.35
                    for k in range(3):
                        a0, b0 = (proj(verts[j % 3]) for j in (k, k + 1))
                        self.chase_contour(np.linspace(a0, b0, 80), phase, GOLD)
                if n == "reflect" and 0 <= age < 0.31:
                    height = abs(a["origin"][1] - a["rim"][1]) * 0.56
                    fold = math.cos(math.pi * smooth(age / 0.31))
                    vertices = [
                        proj(o + [height * math.cos(q), -height * math.sin(q) * fold])
                        for q in (math.pi / 2, 7 * math.pi / 6, 11 * math.pi / 6)
                    ]
                    lift = math.sin(math.pi * age / 0.31)
                    if lift > 0.14:
                        for k in range(3):
                            self.line(vertices[k], vertices[(k + 1) % 3], bgr("beb08b"), 1.6)
                        self.glint(vertices[0], lift, GOLD, 80, 0)
                if cue in ("petals", "eyes"):
                    d = np.asarray(a["base" if cue == "petals" else "eye"]) - o
                    self.radial_flare(proj, o, d, age, ICE, 0.9)
            if n == "linkage":
                self.parallel_details(f, m, t, u)
        elif n in ("wash", "wash-more"):
            o = np.asarray(a["origin"])
            v = smooth(u)
            if n == "wash":
                pin = mix(np.array(INK), np.array([948, 553]), v)
                span = mix(930, 1148, v)
            else:
                pin = mix(np.array([948, 553]), np.array([914, 571]), v)
                span = mix(1148, 1060, v)
            proj = self.view(f, o, span, pin)
            radius = abs(o[1] - a["rim"][1]) * 1920 / span
            colors = {"fire": EMBER, "water": bgr("93bfea"), "wind": ICE, "earth": GOLD}
            for i, (target, ink) in enumerate(zip(a["targets"], a["colors"])):
                frame = m["cues"]["face" + str(i)]
                release = next(e for e in m["events"] if e["action"] == "up" and e["frame"] >= frame)
                age = t - release["frame"] / m["fps"]
                if abs(age) < 0.19:
                    self.pointer(m, t, proj, colors[ink], False)
                # The foil catches the exact boundary of every newly filled face.
                if 0 <= age < 0.32:
                    for rings in self.contours[6 * i : 6 * i + 6]:
                        for ring in rings:
                            self.chase_contour(pin + radius * ring, age / 0.32, colors[ink])
                    if i == len(a["targets"]) - 1:
                        self.glint(proj(o), math.sin(math.pi * age / 0.32), GOLD, 90)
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
            span = mix(start_span, (right - left) * 1.27, pull)
            anchor = mix(thumb, end, pull)
            exit_pose = ramp(u, 0.77, 0.995)
            registered = np.asarray(a["input"]) - (np.asarray(PORT) - HUB) * span / 1920
            proj = self.view(f, mix(anchor, registered, exit_pose), span)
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
            if u > 0.77:
                self.surge(a["edges"][0], proj, ramp(u, 0.78, 0.99), ICE)
                self.glint(proj(a["input"]), ramp(u, 0.91, 1) * 0.84, ICE, 85, 3)
        elif n == "ley":
            o = np.asarray(a["origin"])
            cursor_idx = min(int(t * m["fps"] + 1e-7), len(m["pointer"]) - 1)
            drop = next(e["frame"] for e in m["events"] if e["action"] == "up")
            initial = np.asarray(m["pointer"][cursor_idx][:2] if cursor_idx < drop else a["home"])
            final = np.asarray(a["pins"][0])
            v = ramp(u, 0.03, 0.51)
            span = mix(825, 1170, v)
            start = initial - (np.asarray(PORT) - HUB) * span / 1920
            anchor = mix(start, o + [0, 8], v)
            match = ramp(u, 0.70, 0.99)
            end = final - (np.asarray(STAR) - HUB) * span / 1920
            proj = self.view(f, mix(anchor, end, match), span)
            self.pointer(m, t, proj, ICE)
            for pos in a["pins"][:3]:
                self.flare(proj(pos), t - 2.9, GOLD)
            self.glint(proj(final), ramp(u, 0.87, 1), GOLD, 91, -8)
        elif n == "stars":
            pts = np.asarray(a["points"])
            span = mix(849, 793, ramp(u, 0.06, 0.40))
            # The last star moves into the exact screen center of the waiting child.
            drive = ramp(u, 0.72, 1)
            span = mix(span, 356, drive)
            entry = pts[0] - (np.asarray(STAR) - HUB) * span / 1920
            middle = pts.mean(axis=0) + [4, -4]
            anchor = mix(mix(entry, middle, ramp(u, 0.08, 0.49)), pts[-1], drive)
            proj = self.view(f, anchor, span)
            self.pointer(m, t, proj, GOLD, False)
            for ev in m["events"]:
                if ev["action"] == "up":
                    self.flare(proj(ev["pos"]), t - ev["frame"] / m["fps"], GOLD, 1.25)
            lamp = proj(pts[-1])
            if drive > 0:
                distance = np.hypot(self.grid_x - lamp[0], self.grid_y - lamp[1])
                shade = 1 - 0.58 * drive * (1 - np.exp(-((distance / 208) ** 2)))
                shade = np.uint8(255 * cv2.resize(shade, (self.width, self.h)))
                cv2.multiply(self.canvas, cv2.merge([shade] * 3), dst=self.canvas, scale=1 / 255)
            self.glint(lamp, drive, GOLD, 99, -12)
        elif n in ("socket", "stamp", "orrery"):
            o = np.array(a["origin"])
            if n == "socket":
                v = ramp(u, 0.10, 0.98)
                pin = mix(np.array(HUB), np.array([960, 791]), v)
                proj = self.view(f, o, mix(336, 685, v), pin)
                self.pointer(m, t, proj)
            elif n == "stamp":
                release = next(e["frame"] for e in m["events"] if e["action"] == "up") / m["fps"]
                hit = (release - shot.source_in) / (shot.source_out - shot.source_in)
                age = (u - hit) * shot.frames / 60
                pull = ramp(u, 0, hit)
                pin = mix(np.array([960, 791]), np.array([960, 540]), pull)
                rebound = 27 * math.sin(math.pi * min(1, max(0, age) / 0.32)) ** 2
                span = mix(685, 1210, pull) - rebound
                proj = self.view(f, o, span, pin)
                if age < 0.08:
                    self.pointer(m, t, proj)
                socket_distance = np.linalg.norm(o - a["from"])
                socket_r = np.linalg.norm(np.subtract(a["from"], a["to"])) * 1920 / span
                for k in range(6):
                    # Opposite sockets catch the light together, two frames between pairs.
                    local = age - (k % 3) * 2 / 60
                    if not 0 <= local < 0.41:
                        continue
                    theta = k * math.pi / 3 - math.pi / 2
                    center = proj(o + socket_distance * np.array([math.cos(theta), math.sin(theta)]))
                    v = local / 0.41
                    strength = min(1, local / 0.035 + 0.28, (1 - v) * 3)
                    tilt = math.degrees(theta) - 93 + 187 * smooth(v)
                    radius = socket_r * (1.10 - 0.10 * smooth(v))
                    if v < 0.82:
                        self.arc(center, radius, tilt - 53, 53 * strength, GOLD, 2.4)
                        self.arc(center, radius + 5, tilt - 22, 19 * strength, ICE, 1.3)
                    head = center + radius * np.array(
                        [math.cos(math.radians(tilt)), math.sin(math.radians(tilt))]
                    )
                    self.glint(head, strength, GOLD, 46, tilt + 90)
                self.expose_ink(proj(o), age / 0.50, 615)
                if 0 <= age < 0.29:
                    self.glint(proj(o), (1 - age / 0.29) ** 1.5, GOLD, 185, 0)
            else:
                close = ramp(u, 0.57, 0.99)
                span = mix(mix(1210, 1185, ramp(u, 0, 0.55)), 486, close)
                proj = self.view(f, o, span)
                if close > 0:
                    radius = mix(1300, 317, close)
                    mask = np.zeros(self.canvas.shape[:2], np.uint8)
                    cv2.circle(mask, self.p(proj(o)), round(radius * self.k), 255, -1, cv2.LINE_AA)
                    alpha = mask.astype(np.float32) / 255
                    ground = np.full_like(self.canvas, bgr("0c101b"))
                    cv2.blendLinear(ground, self.canvas, 1 - alpha, alpha, dst=self.canvas)
                    if close > 0.72:
                        self.arc(
                            proj(o), radius + 6, -90, 360 * ramp(close, 0.72, 1), bgr("a88d58"), 1.4
                        )
        else:
            raise KeyError(n)
        cv2.LUT(self.canvas, self.lut, self.canvas)
        cv2.transform(self.canvas, self.grade, dst=self.canvas)
        return self.canvas
