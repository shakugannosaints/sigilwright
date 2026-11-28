"""Screen-space mattes between live plates and contours from the game's saved paint."""

import math

import cv2
import numpy as np

# Pins where two different native cameras meet, on the 1920 × 1080 edit.
INK = (1014, 650)
PORT = (1172, 554)
STAR = (618, 624)
HUB = (960, 540)


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


class Splices:
    def __init__(self, width, height):
        self.size = (width, height)
        # Half-resolution distance fields. Calculate the feather before upsampling.
        y, x = np.mgrid[: max(1, height // 2), : max(1, width // 2)]
        self.x = (x.astype(np.float32) + 0.5) * 1920 / x.shape[1]
        self.y = (y.astype(np.float32) + 0.5) * 1080 / y.shape[0]

    def composite(self, old, new, matte):
        alpha = cv2.resize(matte.astype(np.float32), self.size, interpolation=cv2.INTER_LINEAR)
        cv2.blendLinear(old, new, 1 - alpha, alpha, dst=new)

    def light(self, frame, field, bgr):
        small = np.uint8(np.clip(field[:, :, None] * np.asarray(bgr, np.float32), 0, 255))
        cv2.add(frame, cv2.resize(small, self.size, interpolation=cv2.INTER_LINEAR), dst=frame)

    def join(self, name, old, new, p):
        if p <= 0:
            new[:] = old
            return
        if p >= 1:
            return
        v = float(ease(p))
        center = {"wash": INK, "ley": PORT, "stars": STAR, "socket": HUB}[name]
        x, y = self.x - center[0], self.y - center[1]
        if name == "stars":
            # A contact cut. The distant field changes in two frames; the registered lamp
            # survives the cut for another six, at its original screen position.
            dist2 = x * x + y * y
            time = 0.22 + 0.56 * np.exp(-dist2 / (108 * 108))
            self.composite(old, new, ease((p - time + 0.12) / 0.24))
            flare = np.exp(-abs(y + x * 0.13) / 2.0 - abs(x) / 137)
            self.light(new, flare * math.sin(math.pi * p) ** 2, (104, 164, 220))
            return
        if name == "wash":
            # Each of six angled leaves cuts forward into the next. Their hard returns
            # follow the same sixty-degree interval as the wheel being painted.
            theta = np.arctan2(y, x) + math.pi / 2 - 0.44 * (1 - v)
            local = (theta + math.pi / 6) % (math.pi / 3) - math.pi / 6
            radius = np.hypot(x, y)
            distance = 1700 * v - 12 - radius * (0.88 * np.cos(local) + 0.69 * np.sin(local))
            color = (99, 173, 221)
            lip = 22
        elif name == "ley":
            # The first opening is a wire-width slit. Its two banks then part in the
            # direction in which the native connector carries energy.
            reach = 2 + 2180 * ease(p / 0.28)
            bore = 2 + 829 * ease((p - 0.18) / 0.82)
            normal = y - 0.055 * x
            distance = np.minimum(reach - abs(x), bore - abs(normal))
            color = (151, 205, 208)
            lip = 12
        else:
            # A rotating highlight on a circular bore, registered to the center
            # of the next parent drawing. Its outer and inner rims travel together.
            radius = np.hypot(x, y)
            distance = 1195 * (p**1.58) - 5 - radius
            color = (112, 184, 234)
            lip = 16
        self.composite(old, new, ease((distance + 2.5) / 5))
        life = min(1, p * 9, (1 - p) * 10)
        hairline = np.exp(-abs(distance) / 2.7)
        shoulder = 0.34 * np.exp(-abs(distance + lip) / 2.3)
        foil = 0.19 * np.clip(1 - abs(distance + lip / 2) / (lip / 2), 0, 1)
        energy = life * (hairline + shoulder + foil)
        if name == "ley":
            energy *= 0.38 + 0.62 * np.exp(-(((abs(x) - 1550 * p) / 325) ** 2))
        self.light(new, energy, color)

    def reveal_skins(self, base, four, progress):
        if progress >= 1:
            return
        if progress <= 0:
            four[:] = base
            return
        # Expose native paper and metal from the common center. A thin lip marks
        # the boundary without superimposing two copies of the game interface.
        x, y = self.x - 960, self.y - 549
        stagger = np.where(x * y < 0, 67, 0)
        d = 1460 * ease(progress) - 8 - 0.82 * abs(x) - 0.9 * abs(y) - stagger
        self.composite(base, four, ease((d + 3) / 6))
        self.light(four, 0.60 * np.exp(-abs(d) / 3.8) * math.sin(math.pi * progress), (100, 171, 209))


def paint_contours(document):
    """Sample the actual oriented boundary spans, in commit order and with screen Y down."""
    contours = []
    for fill in document["areaPaint"]["fills"]:
        rings = []
        for loop in fill["loops"]:
            segments = []
            for edge in loop:
                curve = edge["curve"]
                start, end = edge["from"], edge["to"]
                if curve["t"] == "seg":
                    a = np.array([curve["a"]["x"], curve["a"]["y"]])
                    b = np.array([curve["b"]["x"], curve["b"]["y"]])
                    segments.append(np.array([a + (b - a) * start]))
                elif curve["t"] == "circle":
                    n = max(2, math.ceil(abs(end - start) * 180))
                    theta = np.linspace(start, end, n, endpoint=False) * math.tau
                    c = curve["c"]
                    segments.append(
                        np.column_stack(
                            (c["x"] + curve["r"] * np.cos(theta), c["y"] + curve["r"] * np.sin(theta))
                        )
                    )
                else:
                    raise ValueError(f"Unexpected saved boundary {curve['t']}")
            points = np.concatenate(segments) * [1, -1]
            closed = np.vstack((points, points[0]))
            lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(closed, axis=0), axis=1))]
            positions = np.linspace(0, lengths[-1], 96, endpoint=False)
            ring = np.column_stack([np.interp(positions, lengths, closed[:, j]) for j in (0, 1)])
            # Identical rotational copies can start at different topology joins.
            # Run the leaf in the same direction from its outer shoulder on all six.
            after = np.roll(ring, -1, axis=0)
            if np.sum(ring[:, 0] * after[:, 1] - ring[:, 1] * after[:, 0]) < 0:
                ring = ring[::-1]
            center = ring.mean(axis=0)
            direction = center + 0.23 * np.array([-center[1], center[0]])
            if np.linalg.norm(direction) < 0.01:
                direction = np.array([0.0, -1.0])
            rings.append(np.roll(ring, -np.argmax(ring @ direction), axis=0))
        contours.append(rings)
    return contours
